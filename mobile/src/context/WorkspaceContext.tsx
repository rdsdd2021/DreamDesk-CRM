import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import { AppState } from "react-native";
import { MobileApiClient } from "../api/mobileApiClient";
import { MobileCache } from "../utils/cache";
import { useAuth } from "./AuthContext";

export interface WorkspaceConfig {
  workspace_name: string;
  domain_preset: string;
  entity_singular: string;
  entity_plural: string;
  agent_singular: string;
  agent_plural: string;
  won_label: string;
  timezone: string;
  currency: string;
}

export interface SchemaFieldMeta {
  id: string;
  key_name: string;
  display_label: string;
  data_type: "string" | "number" | "date" | "boolean";
  is_filterable: number;
  filter_type: "faceted" | "range" | "search";
  is_visible: number;
  display_order: number;
  icon?: string | null;
  lead_count?: number;
}

export interface DispositionCategoryMeta {
  id: string;
  label: string;
  subtitle?: string;
  behavior: "positive" | "neutral" | "unreachable" | "negative";
  color?: string;
  target_status?: string | null;
  is_funnel_stage?: number;
  is_won?: number;
}

export interface SubDispositionMeta {
  id: string;
  disposition_id?: string;
  name: string;
  code?: string;
  score?: number;
}

export interface DispositionMeta {
  id: string;
  name: string;
  code?: string;
  category: string;
  category_behavior?: "positive" | "neutral" | "unreachable" | "negative";
  category_label?: string;
  color?: string;
  score?: number;
  requires_callback?: number;
  is_active?: number;
  sub_dispositions?: SubDispositionMeta[];
}

export interface SopRuleMeta {
  id: number;
  disposition_id?: string | null;
  sub_disposition_id?: string | null;
  title: string;
  description?: string | null;
  priority?: string;
  sla_hours?: number;
  task_mode?: string;
}

export interface SavedViewMeta {
  id: string;
  name: string;
  filters: Record<string, any>;
  search?: string;
  visible_columns?: string[];
  sort_by?: string;
  sort_order?: "asc" | "desc";
}

export interface CampaignMeta {
  id: string;
  name: string;
  status?: string;
}

const DEFAULT_CONFIG: WorkspaceConfig = {
  workspace_name: "DreamDesk CRM",
  domain_preset: "general",
  entity_singular: "Lead",
  entity_plural: "Leads",
  agent_singular: "Counselor",
  agent_plural: "Counselors",
  won_label: "Converted",
  timezone: "Asia/Kolkata",
  currency: "INR",
};

const CACHE_KEY = "workspace_bootstrap_v2";

const COLOR_MAP: Record<string, { bg: string; text: string; border: string }> = {
  emerald: { bg: "rgba(16, 185, 129, 0.14)", text: "#059669", border: "rgba(16, 185, 129, 0.35)" },
  amber: { bg: "rgba(245, 158, 11, 0.14)", text: "#d97706", border: "rgba(245, 158, 11, 0.35)" },
  blue: { bg: "rgba(59, 130, 246, 0.14)", text: "#2563eb", border: "rgba(59, 130, 246, 0.35)" },
  rose: { bg: "rgba(239, 68, 68, 0.14)", text: "#dc2626", border: "rgba(239, 68, 68, 0.35)" },
  cyan: { bg: "rgba(6, 182, 212, 0.14)", text: "#0284c7", border: "rgba(6, 182, 212, 0.35)" },
  violet: { bg: "rgba(139, 92, 246, 0.14)", text: "#7c3aed", border: "rgba(139, 92, 246, 0.35)" },
  slate: { bg: "rgba(148, 163, 184, 0.14)", text: "#64748b", border: "rgba(148, 163, 184, 0.35)" },
};

function parseJsonSafe<T>(raw: any, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw !== "string") return raw as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface WorkspaceContextType {
  workspaceConfig: WorkspaceConfig;
  schemaFields: SchemaFieldMeta[];
  categories: DispositionCategoryMeta[];
  dispositions: DispositionMeta[];
  sopRules: SopRuleMeta[];
  savedViews: SavedViewMeta[];
  campaigns: CampaignMeta[];
  stages: string[];
  syncVersion: number;
  isLoaded: boolean;
  refreshWorkspace: () => Promise<void>;
  createSavedView: (payload: {
    name: string;
    filters: Record<string, any>;
    search?: string;
    visible_columns?: string[];
    sort_by?: string;
    sort_order?: "asc" | "desc";
  }) => Promise<{ view: SavedViewMeta | null; error?: string }>;
  deleteSavedView: (id: string) => Promise<boolean>;
  getStageColor: (stage: string) => { bg: string; text: string; border: string };
}

const WorkspaceContext = createContext<WorkspaceContextType>({
  workspaceConfig: DEFAULT_CONFIG,
  schemaFields: [],
  categories: [],
  dispositions: [],
  sopRules: [],
  savedViews: [],
  campaigns: [],
  stages: ["New", "Contacted", "Interested", "Follow-up", "Converted", "Unreachable"],
  syncVersion: 0,
  isLoaded: false,
  refreshWorkspace: async () => {},
  createSavedView: async () => ({ view: null }),
  deleteSavedView: async () => false,
  getStageColor: () => COLOR_MAP.slate,
});

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [workspaceConfig, setWorkspaceConfig] = useState<WorkspaceConfig>(DEFAULT_CONFIG);
  const [schemaFields, setSchemaFields] = useState<SchemaFieldMeta[]>([]);
  const [categories, setCategories] = useState<DispositionCategoryMeta[]>([]);
  const [dispositions, setDispositions] = useState<DispositionMeta[]>([]);
  const [sopRules, setSopRules] = useState<SopRuleMeta[]>([]);
  const [savedViews, setSavedViews] = useState<SavedViewMeta[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignMeta[]>([]);
  const [syncVersion, setSyncVersion] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);

  const lastSyncTsRef = useRef<number>(Date.now());
  const appStateRef = useRef<string>(AppState.currentState || "active");

  useEffect(() => {
    MobileCache.get<any>(CACHE_KEY).then((cached) => {
      if (!cached) return;
      if (cached.workspaceConfig) setWorkspaceConfig(cached.workspaceConfig);
      if (Array.isArray(cached.schemaFields)) setSchemaFields(cached.schemaFields);
      if (Array.isArray(cached.categories)) setCategories(cached.categories);
      if (Array.isArray(cached.dispositions)) setDispositions(cached.dispositions);
      if (Array.isArray(cached.sopRules)) setSopRules(cached.sopRules);
      if (Array.isArray(cached.savedViews)) setSavedViews(cached.savedViews);
      if (Array.isArray(cached.campaigns)) setCampaigns(cached.campaigns);
      setIsLoaded(true);
    });
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const [cfgRes, schemaRes, dispRes, catRes, sopRes, viewRes, campRes] = await Promise.all([
        MobileApiClient.fetchJson<{ config?: WorkspaceConfig }>("/api/workspace/config"),
        MobileApiClient.fetchJson<any>("/api/schema?include_counts=1"),
        MobileApiClient.fetchJson<DispositionMeta[]>("/api/dispositions"),
        MobileApiClient.fetchJson<{ categories?: DispositionCategoryMeta[] }>("/api/dispositions/categories"),
        MobileApiClient.fetchJson<{ rules?: SopRuleMeta[] }>("/api/dispositions/sop-rules"),
        MobileApiClient.fetchJson<any[]>("/api/saved-views"),
        MobileApiClient.fetchJson<any>("/api/campaigns"),
      ]);

      const nextCfg = cfgRes.data?.config || workspaceConfig;
      const rawSchema = Array.isArray(schemaRes.data)
        ? schemaRes.data
        : Array.isArray(schemaRes.data?.fields)
        ? schemaRes.data.fields
        : [];
      const nextSchema: SchemaFieldMeta[] = rawSchema
        .filter((f: any) => f && (f.key_name || f.key))
        .map((f: any, idx: number) => ({
          id: String(f.id || f.key_name || f.key || idx),
          key_name: String(f.key_name || f.key),
          display_label: String(f.display_label || f.label || f.key_name || f.key),
          data_type: (f.data_type || "string") as SchemaFieldMeta["data_type"],
          is_filterable: f.is_filterable !== undefined ? Number(f.is_filterable) : 1,
          filter_type: (f.filter_type || "faceted") as SchemaFieldMeta["filter_type"],
          is_visible: f.is_visible !== undefined ? Number(f.is_visible) : 1,
          display_order: Number(f.display_order ?? idx),
          icon: f.icon || null,
          lead_count: f.lead_count !== undefined ? Number(f.lead_count) : undefined,
        }))
        .sort((a: SchemaFieldMeta, b: SchemaFieldMeta) => a.display_order - b.display_order);

      const nextDisps = Array.isArray(dispRes.data) ? dispRes.data : [];
      const nextCats = Array.isArray(catRes.data?.categories) ? catRes.data.categories : [];
      const nextSops = Array.isArray(sopRes.data?.rules) ? sopRes.data.rules : [];
      const nextViews: SavedViewMeta[] = Array.isArray(viewRes.data)
        ? viewRes.data.map((v: any) => ({
            id: String(v.id),
            name: String(v.name || "Untitled View"),
            filters: parseJsonSafe<Record<string, any>>(v.filters, {}),
            search: v.search || undefined,
            visible_columns: parseJsonSafe<string[] | undefined>(v.visible_columns, undefined),
            sort_by: v.sort_by || undefined,
            sort_order: v.sort_order === "asc" ? "asc" : "desc",
          }))
        : [];
      const rawCamps = Array.isArray(campRes.data)
        ? campRes.data
        : Array.isArray(campRes.data?.campaigns)
        ? campRes.data.campaigns
        : [];
      const nextCamps: CampaignMeta[] = rawCamps.map((c: any) => ({
        id: String(c.id),
        name: String(c.name || "Campaign"),
        status: c.status,
      }));

      if (cfgRes.data?.config) setWorkspaceConfig(nextCfg);
      if (!schemaRes.error) setSchemaFields(nextSchema);
      if (!dispRes.error) setDispositions(nextDisps);
      if (!catRes.error) setCategories(nextCats);
      if (!sopRes.error) setSopRules(nextSops);
      if (!viewRes.error) setSavedViews(nextViews);
      if (!campRes.error) setCampaigns(nextCamps);

      setIsLoaded(true);
      await MobileCache.set(CACHE_KEY, {
        workspaceConfig: nextCfg,
        schemaFields: nextSchema,
        categories: nextCats,
        dispositions: nextDisps,
        sopRules: nextSops,
        savedViews: nextViews,
        campaigns: nextCamps,
      });
    } catch {
      setIsLoaded(true);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      void refreshWorkspace();
    }
  }, [isAuthenticated, refreshWorkspace]);

  // Delta sync poll every 15s while app is active
  useEffect(() => {
    if (!isAuthenticated) return;

    const appSub = AppState.addEventListener("change", (next) => {
      appStateRef.current = next;
    });

    const interval = setInterval(async () => {
      if (appStateRef.current !== "active") return;
      const { data } = await MobileApiClient.fetchJson<{
        events?: { type?: string; action?: string; timestamp?: number }[];
        serverTime?: number;
      }>(`/api/sync/events?mode=poll&since=${lastSyncTsRef.current}`);

      if (data?.serverTime) {
        lastSyncTsRef.current = data.serverTime;
      }
      const events = data?.events || [];
      if (events.length === 0) return;

      setSyncVersion((v) => v + 1);
      const needsMetaRefresh = events.some((e) => {
        const s = `${e.type || ""} ${e.action || ""}`.toLowerCase();
        return (
          s.includes("schema") ||
          s.includes("disposition") ||
          s.includes("view") ||
          s.includes("workspace") ||
          s.includes("campaign") ||
          s.includes("sop")
        );
      });
      if (needsMetaRefresh) {
        void refreshWorkspace();
      }
    }, 15_000);

    return () => {
      appSub.remove();
      clearInterval(interval);
    };
  }, [isAuthenticated, refreshWorkspace]);

  const stages = React.useMemo(() => {
    if (categories.length === 0) {
      return ["New", "Contacted", "Interested", "Follow-up", "Converted", "Unreachable"];
    }
    const set = new Set<string>(["New"]);
    for (const c of categories) {
      const s = (c.target_status || c.label || "").trim();
      if (s) set.add(s);
    }
    return Array.from(set);
  }, [categories]);

  const getStageColor = useCallback(
    (stage: string) => {
      const lower = (stage || "").toLowerCase();
      const matchedCat = categories.find(
        (c) =>
          (c.target_status || "").toLowerCase() === lower ||
          (c.label || "").toLowerCase() === lower
      );
      if (matchedCat?.color && COLOR_MAP[matchedCat.color]) {
        return COLOR_MAP[matchedCat.color];
      }
      if (lower === "new") return COLOR_MAP.blue;
      if (lower === "contacted" || lower === "follow-up") return COLOR_MAP.amber;
      if (lower === "interested") return COLOR_MAP.emerald;
      if (lower === "converted" || lower === "won" || lower === "admitted") return COLOR_MAP.violet;
      if (lower === "unreachable" || lower === "not interested" || lower === "closed" || lower === "lost") {
        return COLOR_MAP.rose;
      }
      return COLOR_MAP.slate;
    },
    [categories]
  );

  const createSavedView: WorkspaceContextType["createSavedView"] = async (payload) => {
    const { data, error } = await MobileApiClient.fetchJson<any>("/api/saved-views", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (error || !data) {
      return { view: null, error: error?.message || "Failed to save view" };
    }
    const normalized: SavedViewMeta = {
      id: String(data.id),
      name: String(data.name || payload.name),
      filters: parseJsonSafe<Record<string, any>>(data.filters ?? payload.filters, {}),
      search: data.search || payload.search,
      visible_columns: parseJsonSafe<string[] | undefined>(
        data.visible_columns ?? payload.visible_columns,
        undefined
      ),
      sort_by: data.sort_by || payload.sort_by,
      sort_order: data.sort_order === "asc" ? "asc" : "desc",
    };
    setSavedViews((prev) => [normalized, ...prev]);
    return { view: normalized };
  };

  const deleteSavedView = async (id: string) => {
    const { error } = await MobileApiClient.fetchJson(
      `/api/saved-views?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    if (!error) {
      setSavedViews((prev) => prev.filter((v) => v.id !== id));
      return true;
    }
    return false;
  };

  return (
    <WorkspaceContext.Provider
      value={{
        workspaceConfig,
        schemaFields,
        categories,
        dispositions,
        sopRules,
        savedViews,
        campaigns,
        stages,
        syncVersion,
        isLoaded,
        refreshWorkspace,
        createSavedView,
        deleteSavedView,
        getStageColor,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return useContext(WorkspaceContext);
}
