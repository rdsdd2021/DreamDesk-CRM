package expo.modules.calllogsync

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager

class PhoneStateReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != TelephonyManager.ACTION_PHONE_STATE_CHANGED) return
    val prefs = SyncPrefs(context)
    if (!prefs.enabled && !prefs.callerIdOverlayEnabled) return

    val state = intent.getStringExtra(TelephonyManager.EXTRA_STATE) ?: return
    val now = System.currentTimeMillis()

    when (state) {
      TelephonyManager.EXTRA_STATE_RINGING -> {
        if (prefs.enabled) {
          prefs.ringStartMs = now
        }
        val incomingNumber = intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER)?.trim()
        if (
          !incomingNumber.isNullOrBlank() &&
          prefs.callerIdOverlayEnabled &&
          prefs.serverUrl.isNotBlank() &&
          prefs.sessionCookie.isNotBlank() &&
          Settings.canDrawOverlays(context)
        ) {
          val overlayIntent = Intent(context, CallerIdOverlayService::class.java).apply {
            putExtra(CallerIdOverlayService.EXTRA_INCOMING_NUMBER, incomingNumber)
          }
          try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
              context.startForegroundService(overlayIntent)
            } else {
              context.startService(overlayIntent)
            }
          } catch (_: Exception) {
          }
        }
      }
      TelephonyManager.EXTRA_STATE_OFFHOOK -> {
        if (prefs.enabled) {
          if (prefs.ringStartMs > 0L) {
            val ringSec = ((now - prefs.ringStartMs) / 1000L).toInt()
            if (ringSec in 1..180) {
              prefs.lastRingSec = ringSec
            }
            prefs.ringStartMs = 0L
          }
          prefs.offhookMs = now
        }
      }
      TelephonyManager.EXTRA_STATE_IDLE -> {
        try {
          context.stopService(Intent(context, CallerIdOverlayService::class.java))
        } catch (_: Exception) {
        }
        if (prefs.enabled) {
          prefs.ringStartMs = 0L
          prefs.offhookMs = 0L
          // Expedited immediate sync + delayed follow-ups so Android 14+ FGS limits never delay upload
          CallSyncWorker.enqueueImmediate(context, 0L, "dreamdesk_callsync_now")
          CallSyncWorker.enqueueImmediate(context, 3L, "dreamdesk_callsync_post_call")
          CallSyncWorker.enqueueImmediate(context, 8L, "dreamdesk_callsync_recording_followup")
          // Also nudge ForegroundService if allowed
          CallSyncForegroundService.triggerPostCallSync(context)
        }
      }
    }
  }
}
