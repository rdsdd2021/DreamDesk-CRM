package expo.modules.calllogsync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootCompletedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) {
      return
    }
    val prefs = SyncPrefs(context)
    val hasAuth = prefs.sessionCookie.isNotBlank() && prefs.serverUrl.isNotBlank()
    if (prefs.enabled && prefs.sessionCookie.isNotBlank()) {
      CallSyncWorker.schedulePeriodic(context)
    }
    if (hasAuth || prefs.enabled) {
      CallSyncForegroundService.start(context)
    }
  }
}
