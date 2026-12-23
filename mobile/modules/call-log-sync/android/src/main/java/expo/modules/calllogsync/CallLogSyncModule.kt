package expo.modules.calllogsync

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.CallLog
import android.provider.Settings
import android.telecom.TelecomManager
import androidx.core.content.ContextCompat
import androidx.documentfile.provider.DocumentFile
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CallLogSyncModule : Module() {
  private var pendingFolderPromise: Promise? = null

  private val ctx: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context unavailable")

  override fun definition() = ModuleDefinition {
    Name("CallLogSync")

    Events("onBackfillProgress")

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_CODE_PICK_FOLDER) return@OnActivityResult
      val promise = pendingFolderPromise ?: return@OnActivityResult
      pendingFolderPromise = null

      if (payload.resultCode != Activity.RESULT_OK || payload.data?.data == null) {
        promise.resolve(null)
        return@OnActivityResult
      }

      val uri = payload.data!!.data!!
      try {
        val takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION
        ctx.contentResolver.takePersistableUriPermission(uri, takeFlags)
      } catch (_: Exception) {
        // Some OEM providers already persist or ignore
      }

      val doc = DocumentFile.fromTreeUri(ctx, uri)
      val displayName = doc?.name ?: uri.lastPathSegment ?: "Selected Folder"

      val prefs = SyncPrefs(ctx)
      prefs.recordingTreeUri = uri.toString()
      prefs.recordingFolderName = displayName

      promise.resolve(
        mapOf(
          "uri" to uri.toString(),
          "displayName" to displayName
        )
      )
    }

    Function("getDeviceBrandInfo") {
      val defaultDialer = try {
        val telecom = ctx.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
        telecom?.defaultDialerPackage ?: ""
      } catch (_: Exception) {
        ""
      }
      mapOf(
        "manufacturer" to (Build.MANUFACTURER ?: ""),
        "brand" to (Build.BRAND ?: ""),
        "model" to (Build.MODEL ?: ""),
        "androidVersion" to (Build.VERSION.RELEASE ?: ""),
        "sdkInt" to Build.VERSION.SDK_INT,
        "defaultDialerPackage" to defaultDialer,
        "isGoogleDialer" to (defaultDialer == "com.google.android.dialer")
      )
    }

    Function("getAvailableSims") {
      val sims = SimMatcher.getActiveSimList(ctx)
      val recentAccounts = SimMatcher.getRecentAccounts(ctx)
      mapOf(
        "sims" to sims.map {
          mapOf(
            "slotIndex" to it.slotIndex,
            "subscriptionId" to it.subscriptionId,
            "iccId" to it.iccId,
            "carrierName" to it.carrierName,
            "displayName" to it.displayName,
            "number" to it.number
          )
        },
        "recentAccountIds" to recentAccounts.map { it.accountId },
        "recentAccounts" to recentAccounts.map {
          mapOf(
            "accountId" to it.accountId,
            "component" to it.component,
            "sampleNumber" to it.sampleNumber,
            "lastCallMs" to it.lastCallMs.toDouble(),
            "callCount" to it.callCount
          )
        }
      )
    }

    Function("configureSync") { config: Map<String, Any?> ->
      val prefs = SyncPrefs(ctx)
      if (config.containsKey("serverUrl")) {
        prefs.serverUrl = config["serverUrl"]?.toString() ?: ""
      }
      if (config.containsKey("sessionCookie")) {
        prefs.sessionCookie = config["sessionCookie"]?.toString() ?: ""
      }
      if (config.containsKey("appVersion")) {
        prefs.appVersion = config["appVersion"]?.toString() ?: "2.0.0"
      }
      if (config.containsKey("workSimSlot")) {
        prefs.workSimSlot = (config["workSimSlot"] as? Number)?.toInt() ?: -1
      }
      if (config.containsKey("workSimSubId")) {
        prefs.workSimSubId = (config["workSimSubId"] as? Number)?.toInt() ?: -1
      }
      if (config.containsKey("workSimIccId")) {
        prefs.workSimIccId = config["workSimIccId"]?.toString() ?: ""
      }
      if (config.containsKey("workSimAccountId")) {
        prefs.workSimAccountId = config["workSimAccountId"]?.toString() ?: ""
        prefs.skippedSimCount = 0
        prefs.lastSkippedAccountId = ""
        prefs.lastSkippedAtMs = 0L
      }
      if (config.containsKey("workSimLabel")) {
        prefs.workSimLabel = config["workSimLabel"]?.toString() ?: ""
      }
      if (config.containsKey("workSimRawLabel")) {
        prefs.workSimRawLabel = config["workSimRawLabel"]?.toString() ?: ""
      }
      if (config.containsKey("recordingEnabled")) {
        prefs.recordingEnabled = (config["recordingEnabled"] as? Boolean) ?: true
      }
      if (config.containsKey("callerIdOverlayEnabled")) {
        prefs.callerIdOverlayEnabled = (config["callerIdOverlayEnabled"] as? Boolean) ?: true
      }
      val wasEnabled = prefs.enabled
      if (config.containsKey("enabled")) {
        prefs.enabled = (config["enabled"] as? Boolean) ?: false
      }

      if (prefs.enabled && prefs.sessionCookie.isNotBlank()) {
        CallSyncWorker.schedulePeriodic(ctx)
        if (!wasEnabled) {
          CallSyncWorker.enqueueImmediate(ctx, 0L, "dreamdesk_callsync_now")
        }
      } else {
        CallSyncWorker.cancelAll(ctx)
      }

      val hasAuth = prefs.sessionCookie.isNotBlank() && prefs.serverUrl.isNotBlank()
      if (hasAuth || prefs.enabled) {
        CallSyncForegroundService.start(ctx)
      } else {
        CallSyncForegroundService.stop(ctx)
      }

      buildHealthMap()
    }

    Function("clearAuthAndStop") {
      val prefs = SyncPrefs(ctx)
      prefs.clearAuth()
      CallSyncForegroundService.stop(ctx)
      CallSyncWorker.cancelAll(ctx)
    }

    AsyncFunction("pickRecordingFolder") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("NO_ACTIVITY", "Current activity is unavailable", null)
        return@AsyncFunction
      }
      pendingFolderPromise = promise
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
      }
      activity.startActivityForResult(intent, REQUEST_CODE_PICK_FOLDER)
    }

    Function("checkPermissionsAndHealth") {
      buildHealthMap()
    }

    Function("requestBatteryOptimizationExemption") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        try {
          val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:${ctx.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          ctx.startActivity(intent)
          return@Function true
        } catch (_: Exception) {
          try {
            val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
              addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(fallback)
            return@Function true
          } catch (_: Exception) {
            return@Function false
          }
        }
      }
      true
    }

    Function("requestOverlayPermission") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        try {
          val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION).apply {
            data = Uri.parse("package:${ctx.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          ctx.startActivity(intent)
          return@Function true
        } catch (_: Exception) {
          return@Function false
        }
      }
      true
    }

    AsyncFunction("syncNow") { promise: Promise ->
      Thread {
        try {
          CallSyncWorker.executeSync(ctx)
        } catch (_: Exception) {
          CallSyncWorker.enqueueImmediate(ctx, 0L, "dreamdesk_callsync_now")
        }
        promise.resolve(buildHealthMap())
      }.start()
    }

    AsyncFunction("startFullBackfill") { promise: Promise ->
      Thread {
        try {
          CallSyncWorker.executeFullBackfill(ctx) { progress ->
            try {
              sendEvent("onBackfillProgress", progress)
            } catch (_: Exception) {}
          }
        } catch (_: Exception) {
          // status persisted inside SyncPrefs
        }
        promise.resolve(buildHealthMap())
      }.start()
    }

    Function("getLatestWorkSimCall") { sinceMs: Double ->
      val hasCallLog = ContextCompat.checkSelfPermission(
        ctx, Manifest.permission.READ_CALL_LOG
      ) == PackageManager.PERMISSION_GRANTED
      if (!hasCallLog) return@Function null

      val prefs = SyncPrefs(ctx)
      val floor = sinceMs.toLong()
      val cursor = ctx.contentResolver.query(
        CallLog.Calls.CONTENT_URI,
        null,
        "${CallLog.Calls.DATE} >= ?",
        arrayOf(floor.toString()),
        "${CallLog.Calls.DATE} DESC"
      ) ?: return@Function null

      cursor.use { c ->
        val numIdx = c.getColumnIndex(CallLog.Calls.NUMBER)
        val typeIdx = c.getColumnIndex(CallLog.Calls.TYPE)
        val dateIdx = c.getColumnIndex(CallLog.Calls.DATE)
        val durIdx = c.getColumnIndex(CallLog.Calls.DURATION)
        while (c.moveToNext()) {
          if (!SimMatcher.matchesWorkSim(ctx, c, prefs, recordSkippedDiag = false)) continue
          val rawType = if (typeIdx >= 0) c.getInt(typeIdx) else CallLog.Calls.OUTGOING_TYPE
          val callType = when (rawType) {
            CallLog.Calls.INCOMING_TYPE -> "incoming"
            CallLog.Calls.MISSED_TYPE -> "missed"
            CallLog.Calls.REJECTED_TYPE, CallLog.Calls.BLOCKED_TYPE -> "rejected"
            else -> "outgoing"
          }
          return@Function mapOf(
            "number" to (if (numIdx >= 0) c.getString(numIdx) ?: "" else ""),
            "callType" to callType,
            "durationSec" to (if (durIdx >= 0) c.getInt(durIdx).coerceAtLeast(0) else 0),
            "timestampMs" to (if (dateIdx >= 0) c.getLong(dateIdx).toDouble() else 0.0),
            "simLabel" to prefs.workSimLabel
          )
        }
      }
      null
    }
  }

  private fun hasPerm(permission: String): Boolean {
    return ContextCompat.checkSelfPermission(ctx, permission) == PackageManager.PERMISSION_GRANTED
  }

  private fun buildHealthMap(): Map<String, Any?> {
    val prefs = SyncPrefs(ctx)
    val store = SyncQueueStore(ctx)
    val (pendingCalls, pendingRecs) = store.getCounts()
    val hasNotif = if (Build.VERSION.SDK_INT >= 33) {
      hasPerm(Manifest.permission.POST_NOTIFICATIONS)
    } else {
      true
    }
    return mapOf(
      "hasCallLogPermission" to hasPerm(Manifest.permission.READ_CALL_LOG),
      "hasPhoneStatePermission" to hasPerm(Manifest.permission.READ_PHONE_STATE),
      "hasPhoneNumbersPermission" to (if (Build.VERSION.SDK_INT >= 26) hasPerm(Manifest.permission.READ_PHONE_NUMBERS) else true),
      "hasNotificationsPermission" to hasNotif,
      "batteryExempt" to CallSyncWorker.isBatteryOptimizationExempt(ctx),
      "canDrawOverlays" to (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(ctx) else true),
      "callerIdOverlayEnabled" to prefs.callerIdOverlayEnabled,
      "enabled" to prefs.enabled,
      "workSimSlot" to prefs.workSimSlot,
      "workSimSubId" to prefs.workSimSubId,
      "workSimAccountId" to prefs.workSimAccountId,
      "workSimLabel" to prefs.workSimLabel,
      "recordingEnabled" to prefs.recordingEnabled,
      "recordingTreeUri" to prefs.recordingTreeUri,
      "recordingFolderName" to prefs.recordingFolderName,
      "pendingCallsCount" to pendingCalls,
      "pendingRecordingsCount" to pendingRecs,
      "lastSyncAtMs" to prefs.lastSyncAtMs.toDouble(),
      "lastCallAtMs" to prefs.lastCallAtMs.toDouble(),
      "lastError" to prefs.lastError,
      "deviceId" to prefs.deviceId,
      "skippedSimCount" to prefs.skippedSimCount,
      "lastSkippedAccountId" to prefs.lastSkippedAccountId,
      "lastSkippedAtMs" to prefs.lastSkippedAtMs.toDouble(),
      "backfillCompleted" to prefs.backfillCompleted,
      "backfillStatus" to prefs.backfillStatus,
      "backfillTotal" to prefs.backfillTotal,
      "backfillDone" to prefs.backfillDone,
      "backfillInserted" to prefs.backfillInserted,
      "backfillMatched" to prefs.backfillMatched,
      "backfillOldestMs" to prefs.backfillOldestMs.toDouble(),
      "backfillNewestMs" to prefs.backfillNewestMs.toDouble(),
      "backfillCompletedAtMs" to prefs.backfillCompletedAtMs.toDouble()
    )
  }

  companion object {
    private const val REQUEST_CODE_PICK_FOLDER = 9182
  }
}
