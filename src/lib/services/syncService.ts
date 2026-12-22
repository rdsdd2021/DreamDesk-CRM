// DreamDesk CRM - Lightweight Real-time Sync Service
import { getDatabase } from "@/lib/db/database";
import type { SyncEvent, SyncEventType } from "@/types/sync";

export type { SyncEvent, SyncEventType } from "@/types/sync";

class SyncEventBus {
  private listeners: Set<(event: SyncEvent) => void> = new Set();
  private eventHistory: SyncEvent[] = [];
  private readonly maxHistory = 500;
  private currentVersion: number = Date.now();

  /**
   * Broadcast an event to all connected clients (SSE) and record in ring buffer.
   */
  publish(
    type: SyncEventType,
    action: string,
    details?: { entityId?: string | number; userId?: string; data?: Record<string, unknown> | unknown }
  ): SyncEvent {
    const event: SyncEvent = {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      type,
      action,
      entityId: details?.entityId,
      userId: details?.userId,
      timestamp: Date.now(),
      data: details?.data,
    };

    this.currentVersion = event.timestamp;
    this.eventHistory.push(event);
    if (this.eventHistory.length > this.maxHistory) {
      this.eventHistory.shift();
    }

    // Notify all active SSE streams
    this.listeners.forEach((listener) => {
      try {
        listener(event);
      } catch (err) {
        console.warn("Failed to dispatch sync event to listener:", err);
      }
    });

    return event;
  }

  /**
   * Subscribes a listener function (used by SSE response stream).
   * Returns an unsubscribe function.
   */
  subscribe(listener: (event: SyncEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Gets events that occurred after a given timestamp.
   */
  getEventsSince(sinceTimestamp: number): SyncEvent[] {
    const since = Number.isFinite(sinceTimestamp) && sinceTimestamp > 0 ? sinceTimestamp : 0;
    const recent = this.eventHistory.filter((e) => e.timestamp > since);
    if (this.eventHistory.length > 0) return recent;

    // Cold-start fallback: only query SQLite activity_logs when in-memory buffer is empty
    try {
      const db = getDatabase();
      const sinceIso = new Date(since).toISOString().replace("T", " ").slice(0, 19);
      const rows = db
        .prepare(
          `SELECT id, action_type, description, affected_count, created_at, performed_by
           FROM activity_logs 
           WHERE created_at > ?
           ORDER BY created_at ASC LIMIT 50`
        )
        .all(sinceIso) as Array<{
          id: string | number;
          action_type: string;
          description: string;
          affected_count: number;
          created_at: string;
          performed_by: string;
        }>;

      return rows.map((r) => {
        const rawTs = String(r.created_at || "").trim();
        const utcIso =
          rawTs.includes("T") || rawTs.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(rawTs)
            ? rawTs
            : `${rawTs.replace(" ", "T")}Z`;
        const parsedTs = new Date(utcIso).getTime();
        return {
          id: `db-${r.id}`,
          type: "lead_updated" as const,
          action: r.action_type,
          userId: r.performed_by,
          timestamp: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
          data: { description: r.description, count: r.affected_count },
        };
      });
    } catch {
      return [];
    }
  }

  /**
   * Returns current sync version timestamp.
   */
  getVersion(): number {
    return this.currentVersion;
  }

  /**
   * Returns current active listener count.
   */
  getActiveSubscriberCount(): number {
    return this.listeners.size;
  }
}

// Global singleton instance (unconditional so all route bundles share one bus)
const globalForSync = globalThis as unknown as { syncService?: SyncEventBus };
export const SyncService = globalForSync.syncService ?? new SyncEventBus();
globalForSync.syncService = SyncService;
