export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  try {
    const [{ CallSyncService }, { WhatsappService }] = await Promise.all([
      import("@/lib/services/callSyncService"),
      import("@/lib/services/whatsappService"),
    ]);

    CallSyncService.ensureAutoSyncStarted();
    CallSyncService.ensureActiveWatchPoller();
    WhatsappService.ensureSessionAutoCloser();
  } catch (err) {
    console.warn("[Instrumentation] Failed to start background pollers:", err);
  }
}
