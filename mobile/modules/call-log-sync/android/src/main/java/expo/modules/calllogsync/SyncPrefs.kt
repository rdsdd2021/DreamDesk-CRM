package expo.modules.calllogsync

import android.content.Context
import android.content.SharedPreferences
import java.util.UUID

class SyncPrefs(context: Context) {
  private val prefs: SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  var serverUrl: String
    get() = (prefs.getString("serverUrl", "") ?: "").trim().trimEnd('/')
    set(v) = prefs.edit().putString("serverUrl", v.trim().trimEnd('/')).apply()

  var sessionCookie: String
    get() = (prefs.getString("sessionCookie", "") ?: "").trim()
    set(v) = prefs.edit().putString("sessionCookie", v.trim()).apply()

  val deviceId: String
    get() {
      val existing = prefs.getString("deviceId", null)
      if (!existing.isNullOrBlank()) return existing
      val generated = "dd_${UUID.randomUUID().toString().replace("-", "").take(16)}"
      prefs.edit().putString("deviceId", generated).apply()
      return generated
    }

  var appVersion: String
    get() = prefs.getString("appVersion", "2.0.0") ?: "2.0.0"
    set(v) = prefs.edit().putString("appVersion", v).apply()

  var enabled: Boolean
    get() = prefs.getBoolean("enabled", false)
    set(v) = prefs.edit().putBoolean("enabled", v).apply()

  var workSimSlot: Int
    get() = prefs.getInt("workSimSlot", -1)
    set(v) = prefs.edit().putInt("workSimSlot", v).apply()

  var workSimSubId: Int
    get() = prefs.getInt("workSimSubId", -1)
    set(v) = prefs.edit().putInt("workSimSubId", v).apply()

  var workSimIccId: String
    get() = prefs.getString("workSimIccId", "") ?: ""
    set(v) = prefs.edit().putString("workSimIccId", v).apply()

  var workSimAccountId: String
    get() = prefs.getString("workSimAccountId", "") ?: ""
    set(v) = prefs.edit().putString("workSimAccountId", v).apply()

  var workSimLabel: String
    get() = prefs.getString("workSimLabel", "") ?: ""
    set(v) = prefs.edit().putString("workSimLabel", v).apply()

  var workSimRawLabel: String
    get() = prefs.getString("workSimRawLabel", "") ?: ""
    set(v) = prefs.edit().putString("workSimRawLabel", v).apply()

  var skippedSimCount: Int
    get() = prefs.getInt("skippedSimCount", 0)
    set(v) = prefs.edit().putInt("skippedSimCount", v).apply()

  var lastSkippedAccountId: String
    get() = prefs.getString("lastSkippedAccountId", "") ?: ""
    set(v) = prefs.edit().putString("lastSkippedAccountId", v).apply()

  var lastSkippedAtMs: Long
    get() = prefs.getLong("lastSkippedAtMs", 0L)
    set(v) = prefs.edit().putLong("lastSkippedAtMs", v).apply()

  var recordingTreeUri: String
    get() = prefs.getString("recordingTreeUri", "") ?: ""
    set(v) = prefs.edit().putString("recordingTreeUri", v).apply()

  var recordingFolderName: String
    get() = prefs.getString("recordingFolderName", "") ?: ""
    set(v) = prefs.edit().putString("recordingFolderName", v).apply()

  var recordingEnabled: Boolean
    get() = prefs.getBoolean("recordingEnabled", true)
    set(v) = prefs.edit().putBoolean("recordingEnabled", v).apply()

  var callerIdOverlayEnabled: Boolean
    get() = prefs.getBoolean("callerIdOverlayEnabled", true)
    set(v) = prefs.edit().putBoolean("callerIdOverlayEnabled", v).apply()

  var lastSyncAtMs: Long
    get() = prefs.getLong("lastSyncAtMs", 0L)
    set(v) = prefs.edit().putLong("lastSyncAtMs", v).apply()

  var lastCallAtMs: Long
    get() = prefs.getLong("lastCallAtMs", 0L)
    set(v) = prefs.edit().putLong("lastCallAtMs", v).apply()

  var lastError: String
    get() = prefs.getString("lastError", "") ?: ""
    set(v) = prefs.edit().putString("lastError", v).apply()

  var ringStartMs: Long
    get() = prefs.getLong("ringStartMs", 0L)
    set(v) = prefs.edit().putLong("ringStartMs", v).apply()

  var offhookMs: Long
    get() = prefs.getLong("offhookMs", 0L)
    set(v) = prefs.edit().putLong("offhookMs", v).apply()

  var lastRingSec: Int
    get() = prefs.getInt("lastRingSec", -1)
    set(v) = prefs.edit().putInt("lastRingSec", v).apply()

  var lastNotifiedId: Long
    get() = prefs.getLong("lastNotifiedId", -1L)
    set(v) = prefs.edit().putLong("lastNotifiedId", v).apply()

  var backfillCompleted: Boolean
    get() = prefs.getBoolean("backfillCompleted", false)
    set(v) = prefs.edit().putBoolean("backfillCompleted", v).apply()

  var backfillStatus: String
    get() = prefs.getString("backfillStatus", "idle") ?: "idle"
    set(v) = prefs.edit().putString("backfillStatus", v).apply()

  var backfillTotal: Int
    get() = prefs.getInt("backfillTotal", 0)
    set(v) = prefs.edit().putInt("backfillTotal", v).apply()

  var backfillDone: Int
    get() = prefs.getInt("backfillDone", 0)
    set(v) = prefs.edit().putInt("backfillDone", v).apply()

  var backfillInserted: Int
    get() = prefs.getInt("backfillInserted", 0)
    set(v) = prefs.edit().putInt("backfillInserted", v).apply()

  var backfillMatched: Int
    get() = prefs.getInt("backfillMatched", 0)
    set(v) = prefs.edit().putInt("backfillMatched", v).apply()

  var backfillOldestMs: Long
    get() = prefs.getLong("backfillOldestMs", 0L)
    set(v) = prefs.edit().putLong("backfillOldestMs", v).apply()

  var backfillNewestMs: Long
    get() = prefs.getLong("backfillNewestMs", 0L)
    set(v) = prefs.edit().putLong("backfillNewestMs", v).apply()

  var backfillCompletedAtMs: Long
    get() = prefs.getLong("backfillCompletedAtMs", 0L)
    set(v) = prefs.edit().putLong("backfillCompletedAtMs", v).apply()

  fun clearAuth() {
    prefs.edit()
      .putString("sessionCookie", "")
      .putBoolean("enabled", false)
      .putLong("lastNotifiedId", -1L)
      .apply()
  }

  fun hasWorkSimConfigured(): Boolean {
    return workSimSlot >= 0 || workSimSubId >= 0 || workSimAccountId.isNotBlank() || workSimIccId.isNotBlank()
  }

  companion object {
    private const val PREFS_NAME = "dreamdesk_callsync_prefs"
  }
}
