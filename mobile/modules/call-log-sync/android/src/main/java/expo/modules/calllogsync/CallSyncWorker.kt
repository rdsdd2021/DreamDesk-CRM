package expo.modules.calllogsync

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.CallLog
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class CallSyncWorker(
  appContext: Context,
  params: WorkerParameters
) : CoroutineWorker(appContext, params) {

  override suspend fun doWork(): Result {
    return if (executeSync(applicationContext)) Result.success() else Result.retry()
  }

  companion object {
    private const val PERIODIC_WORK_NAME = "dreamdesk_callsync_periodic"
    private val syncLock = Any()

    private val sharedClient: OkHttpClient by lazy {
      OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .build()
    }

    fun executeSync(context: Context): Boolean = synchronized(syncLock) {
      val appCtx = context.applicationContext
      val prefs = SyncPrefs(appCtx)
      if (!prefs.enabled || prefs.serverUrl.isBlank() || prefs.sessionCookie.isBlank()) {
        return true
      }

      val store = SyncQueueStore(appCtx)

      // 1. Scan new Work-SIM CallLog entries
      try {
        scanNewWorkSimCalls(appCtx, prefs, store)
      } catch (e: Exception) {
        prefs.lastError = "Scan error: ${e.message ?: "unknown"}"
      }

      // 2. Push pending calls + heartbeat
      val pendingCalls = store.getPendingCalls(50)
      val (qCalls, qRecs) = store.getCounts()
      val batteryExempt = isBatteryOptimizationExempt(appCtx)

      try {
        val payload = JSONObject().apply {
          put(
            "device",
            JSONObject().apply {
              put("device_id", prefs.deviceId)
              put("device_model", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
              put("android_version", Build.VERSION.RELEASE ?: "")
              put("app_version", prefs.appVersion)
              if (prefs.workSimSlot >= 0) put("work_sim_slot", prefs.workSimSlot)
              if (prefs.workSimLabel.isNotBlank()) put("work_sim_label", prefs.workSimLabel)
              put("recording_enabled", prefs.recordingEnabled)
              put("recording_folder_configured", prefs.recordingTreeUri.isNotBlank())
              put("battery_exempt", batteryExempt)
              put("pending_calls_count", qCalls)
              put("pending_recordings_count", qRecs)
              if (prefs.lastCallAtMs > 0) put("last_call_at", prefs.lastCallAtMs.toString())
              if (prefs.lastError.isNotBlank()) put("last_error", prefs.lastError)
            }
          )
          val callsArr = JSONArray()
          for (c in pendingCalls) {
            callsArr.put(
              JSONObject().apply {
                put("client_call_id", c.clientCallId)
                put("contact_number", c.contactNumber)
                put("call_type", c.callType)
                put("call_timestamp_ms", c.callTimestampMs)
                put("duration_sec", c.durationSec)
                if (c.ringSec != null) put("ring_sec", c.ringSec)
                if (!c.contactName.isNullOrBlank()) put("contact_name", c.contactName)
                if (!c.simLabel.isNullOrBlank()) put("sim_label", c.simLabel)
                put("expecting_recording", c.expectingRecording)
              }
            )
          }
          put("calls", callsArr)
        }

        val req = Request.Builder()
          .url("${prefs.serverUrl}/api/mobile/call-logs/sync")
          .header("Cookie", prefs.sessionCookie)
          .header("Accept", "application/json")
          .post(payload.toString().toRequestBody("application/json".toMediaType()))
          .build()

        sharedClient.newCall(req).execute().use { res ->
          val bodyStr = res.body?.string() ?: ""
          if (res.code == 401) {
            prefs.lastError = "Session expired — please sign in again"
            return true
          }
          if (!res.isSuccessful) {
            prefs.lastError = "Sync HTTP ${res.code}"
            store.bumpCallRetries(pendingCalls.map { it.clientCallId })
            return false
          }

          val json = if (bodyStr.isNotBlank()) JSONObject(bodyStr) else JSONObject()
          val results = json.optJSONArray("results") ?: JSONArray()
          val callsById = pendingCalls.associateBy { it.clientCallId }
          val doneIds = mutableListOf<String>()

          for (i in 0 until results.length()) {
            val r = results.optJSONObject(i) ?: continue
            val cid = r.optString("client_call_id", "")
            val status = r.optString("status", "")
            val callLogId = if (r.has("call_log_id") && !r.isNull("call_log_id")) r.optLong("call_log_id") else null
            val callHash = r.optString("call_hash", "").takeIf { it.isNotBlank() }

            if (cid.isNotBlank() && (status == "inserted" || status == "duplicate" || status == "skipped")) {
              doneIds.add(cid)
            }

            val orig = callsById[cid]
            if (orig != null && orig.durationSec > 0 && prefs.recordingEnabled && prefs.recordingTreeUri.isNotBlank()) {
              val callEndMs = orig.callTimestampMs + (orig.durationSec * 1000L)
              val match = RecordingMatcher.findBestMatch(
                appCtx,
                prefs.recordingTreeUri,
                orig.contactNumber,
                orig.contactName,
                callEndMs,
                store
              )
              if (match != null && (callLogId != null || callHash != null)) {
                store.enqueueRecording(
                  callLogId = callLogId,
                  callHash = callHash,
                  fileUri = match.uri,
                  fileName = match.fileName,
                  mimeType = match.mimeType
                )
              }
            }
          }

          if (doneIds.isNotEmpty()) {
            store.deletePendingCalls(doneIds)
          }
          prefs.lastSyncAtMs = System.currentTimeMillis()
          prefs.lastError = ""
        }
      } catch (e: Exception) {
        prefs.lastError = "Network error: ${e.message ?: "unreachable"}"
        store.bumpCallRetries(pendingCalls.map { it.clientCallId })
        return false
      }

      // 3. Upload pending recordings
      uploadPendingRecordings(appCtx, prefs, store)
      return true
    }

    private fun scanNewWorkSimCalls(appCtx: Context, prefs: SyncPrefs, store: SyncQueueStore) {
      val hasCallLog = ContextCompat.checkSelfPermission(
        appCtx, Manifest.permission.READ_CALL_LOG
      ) == PackageManager.PERMISSION_GRANTED
      if (!hasCallLog) return

      val now = System.currentTimeMillis()
      val storedCursor = store.getLastCallDateMs()
      val lookbackFloor = now - 24L * 3600L * 1000L
      val sinceMs = if (storedCursor > lookbackFloor) storedCursor else lookbackFloor

      val cursor = appCtx.contentResolver.query(
        CallLog.Calls.CONTENT_URI,
        null,
        "${CallLog.Calls.DATE} > ?",
        arrayOf(sinceMs.toString()),
        "${CallLog.Calls.DATE} ASC"
      ) ?: return

      var newestDateMs = storedCursor
      cursor.use { c ->
        val idIdx = c.getColumnIndex(CallLog.Calls._ID)
        val numIdx = c.getColumnIndex(CallLog.Calls.NUMBER)
        val typeIdx = c.getColumnIndex(CallLog.Calls.TYPE)
        val dateIdx = c.getColumnIndex(CallLog.Calls.DATE)
        val durIdx = c.getColumnIndex(CallLog.Calls.DURATION)
        val nameIdx = c.getColumnIndex(CallLog.Calls.CACHED_NAME)

        while (c.moveToNext()) {
          val dateMs = if (dateIdx >= 0) c.getLong(dateIdx) else 0L
          if (dateMs > newestDateMs) newestDateMs = dateMs

          if (!SimMatcher.matchesWorkSim(appCtx, c, prefs)) {
            continue
          }

          val rawNum = if (numIdx >= 0) (c.getString(numIdx) ?: "").trim() else ""
          if (rawNum.isBlank()) continue

          val callId = if (idIdx >= 0) c.getString(idIdx) ?: "" else ""
          val rawType = if (typeIdx >= 0) c.getInt(typeIdx) else CallLog.Calls.OUTGOING_TYPE
          val callType = when (rawType) {
            CallLog.Calls.INCOMING_TYPE -> "incoming"
            CallLog.Calls.MISSED_TYPE -> "missed"
            CallLog.Calls.REJECTED_TYPE, CallLog.Calls.BLOCKED_TYPE -> "rejected"
            else -> "outgoing"
          }
          val durationSec = if (durIdx >= 0) c.getInt(durIdx).coerceAtLeast(0) else 0
          val cachedName = if (nameIdx >= 0) c.getString(nameIdx)?.trim() else null

          val ringSec = if (prefs.lastRingSec in 1..180 && kotlin.math.abs(now - dateMs) < 180_000L) {
            val r = prefs.lastRingSec
            prefs.lastRingSec = -1
            r
          } else {
            null
          }

          val expectingRec = durationSec > 0 && prefs.recordingEnabled && prefs.recordingTreeUri.isNotBlank()
          store.enqueueCall(
            QueuedCall(
              clientCallId = "cl_${callId}_$dateMs",
              contactNumber = rawNum,
              callType = callType,
              callTimestampMs = dateMs,
              durationSec = durationSec,
              ringSec = ringSec,
              contactName = cachedName,
              simLabel = prefs.workSimLabel.takeIf { it.isNotBlank() },
              expectingRecording = expectingRec,
              retryCount = 0
            )
          )
          if (dateMs > prefs.lastCallAtMs) {
            prefs.lastCallAtMs = dateMs
          }
        }
      }

      if (newestDateMs > storedCursor) {
        store.setLastCallDateMs(newestDateMs)
      }
    }

    private fun uploadPendingRecordings(appCtx: Context, prefs: SyncPrefs, store: SyncQueueStore) {
      val recs = store.getPendingRecordings(8)
      for (rec in recs) {
        try {
          val uri = Uri.parse(rec.fileUri)
          val bytes = appCtx.contentResolver.openInputStream(uri)?.use { it.readBytes() }
          if (bytes == null || bytes.isEmpty()) {
            store.deletePendingRecording(rec.id)
            continue
          }

          val bodyBuilder = MultipartBody.Builder().setType(MultipartBody.FORM)
          if (rec.callLogId != null && rec.callLogId > 0) {
            bodyBuilder.addFormDataPart("call_log_id", rec.callLogId.toString())
          }
          if (!rec.callHash.isNullOrBlank()) {
            bodyBuilder.addFormDataPart("call_hash", rec.callHash)
          }
          bodyBuilder.addFormDataPart("original_filename", rec.fileName)
          bodyBuilder.addFormDataPart(
            "file",
            rec.fileName,
            bytes.toRequestBody(rec.mimeType.toMediaType())
          )

          val req = Request.Builder()
            .url("${prefs.serverUrl}/api/mobile/call-recordings")
            .header("Cookie", prefs.sessionCookie)
            .post(bodyBuilder.build())
            .build()

          sharedClient.newCall(req).execute().use { res ->
            if (res.isSuccessful) {
              store.markFileUploaded(rec.fileUri)
              store.deletePendingRecording(rec.id)
            } else if (res.code == 400 || res.code == 404 || res.code == 413) {
              store.deletePendingRecording(rec.id)
            } else {
              store.bumpRecordingRetry(rec.id)
            }
          }
        } catch (_: Exception) {
          store.bumpRecordingRetry(rec.id)
        }
      }
    }

    fun isBatteryOptimizationExempt(context: Context): Boolean {
      return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false
      } else {
        true
      }
    }

    fun enqueueImmediate(context: Context, delaySeconds: Long = 0L, uniqueName: String = "dreamdesk_callsync_now") {
      val req = OneTimeWorkRequestBuilder<CallSyncWorker>()
        .setInitialDelay(delaySeconds.coerceAtLeast(0L), TimeUnit.SECONDS)
        .build()
      WorkManager.getInstance(context.applicationContext)
        .enqueueUniqueWork(uniqueName, ExistingWorkPolicy.REPLACE, req)
    }

    fun schedulePeriodic(context: Context) {
      val constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()
      val periodic = PeriodicWorkRequestBuilder<CallSyncWorker>(15, TimeUnit.MINUTES)
        .setConstraints(constraints)
        .build()
      WorkManager.getInstance(context.applicationContext)
        .enqueueUniquePeriodicWork(PERIODIC_WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, periodic)
    }

    fun cancelAll(context: Context) {
      val wm = WorkManager.getInstance(context.applicationContext)
      wm.cancelUniqueWork(PERIODIC_WORK_NAME)
      wm.cancelUniqueWork("dreamdesk_callsync_now")
      wm.cancelUniqueWork("dreamdesk_callsync_recording_followup")
    }
  }
}
