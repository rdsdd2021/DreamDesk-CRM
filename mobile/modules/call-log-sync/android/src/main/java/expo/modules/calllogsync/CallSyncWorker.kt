package expo.modules.calllogsync

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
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
import androidx.work.OutOfQuotaPolicy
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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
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
    private const val BACKFILL_BATCH_SIZE = 100
    private val syncLock = Any()

    @Volatile
    private var isBackfillRunning = false

    private val sharedClient: OkHttpClient by lazy {
      OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()
    }

    private fun toIsoUtc(ms: Long): String {
      if (ms <= 0L) return ""
      val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
      fmt.timeZone = TimeZone.getTimeZone("UTC")
      return fmt.format(Date(ms))
    }

    private fun getColString(c: Cursor, colName: String): String? {
      val idx = c.getColumnIndex(colName)
      if (idx < 0 || c.isNull(idx)) return null
      return try {
        c.getString(idx)?.trim()?.takeIf { it.isNotEmpty() }
      } catch (_: Exception) {
        null
      }
    }

    private fun getColLong(c: Cursor, colName: String): Long? {
      val idx = c.getColumnIndex(colName)
      if (idx < 0 || c.isNull(idx)) return null
      return try {
        c.getLong(idx)
      } catch (_: Exception) {
        null
      }
    }

    private fun getColInt(c: Cursor, colName: String): Int? {
      val idx = c.getColumnIndex(colName)
      if (idx < 0 || c.isNull(idx)) return null
      return try {
        c.getInt(idx)
      } catch (_: Exception) {
        null
      }
    }

    private fun numberTypeLabel(type: Int?): String? = when (type) {
      1 -> "home"
      2 -> "mobile"
      3 -> "work"
      4 -> "fax_work"
      5 -> "fax_home"
      6 -> "pager"
      7 -> "other"
      12 -> "main"
      else -> null
    }

    private fun presentationLabel(pres: Int?): String? = when (pres) {
      CallLog.Calls.PRESENTATION_ALLOWED -> "allowed"
      CallLog.Calls.PRESENTATION_RESTRICTED -> "restricted"
      CallLog.Calls.PRESENTATION_UNKNOWN -> "unknown"
      CallLog.Calls.PRESENTATION_PAYPHONE -> "payphone"
      else -> null
    }

    private fun blockReasonLabel(reason: Int?): String? = when (reason) {
      0 -> "not_blocked"
      1 -> "call_screen"
      2 -> "direct_to_voicemail"
      3 -> "block_list"
      4 -> "pay_phone"
      5 -> "restricted_number"
      6 -> "unknown_number"
      7 -> "not_in_contacts"
      else -> if (reason != null && reason > 0) "blocked_$reason" else null
    }

    /**
     * Captures every safe CallLog.Calls metadata field available across Android API 23-34+.
     */
    private fun extractCallMetadataJson(c: Cursor, prefs: SyncPrefs): String {
      val meta = JSONObject()
      getColString(c, CallLog.Calls._ID)?.let { meta.put("android_call_id", it) }
      getColString(c, CallLog.Calls.CACHED_FORMATTED_NUMBER)?.let { meta.put("formatted_number", it) }
      getColInt(c, CallLog.Calls.CACHED_NUMBER_TYPE)?.let { t ->
        meta.put("cached_number_type_code", t)
        numberTypeLabel(t)?.let { meta.put("cached_number_type", it) }
      }
      getColString(c, CallLog.Calls.CACHED_NUMBER_LABEL)?.let { meta.put("cached_number_label", it) }
      getColString(c, CallLog.Calls.CACHED_LOOKUP_URI)?.let { meta.put("cached_lookup_uri", it) }
      getColString(c, CallLog.Calls.COUNTRY_ISO)?.let { meta.put("country_iso", it.uppercase(Locale.US)) }
      getColString(c, CallLog.Calls.GEOCODED_LOCATION)?.let { meta.put("geocoded_location", it) }
      getColString(c, CallLog.Calls.PHONE_ACCOUNT_ID)?.let { meta.put("phone_account_id", it) }
      getColString(c, CallLog.Calls.PHONE_ACCOUNT_COMPONENT_NAME)?.let { meta.put("phone_account_component", it) }
      getColString(c, CallLog.Calls.VIA_NUMBER)?.let { meta.put("via_number", it) }
      getColInt(c, CallLog.Calls.NUMBER_PRESENTATION)?.let { p ->
        presentationLabel(p)?.let { meta.put("number_presentation", it) }
      }
      getColInt(c, CallLog.Calls.FEATURES)?.let { f ->
        meta.put("features_raw", f)
        meta.put("is_video", (f and 0x01) != 0)
        meta.put("is_pulled_externally", (f and 0x02) != 0)
        meta.put("is_hd_voice", (f and 0x04) != 0)
        meta.put("is_wifi_call", (f and 0x08) != 0)
        meta.put("is_assisted_dialing", (f and 0x10) != 0)
        meta.put("is_rtt", (f and 0x20) != 0)
        meta.put("is_volte", (f and 0x40) != 0)
      }
      getColInt(c, "block_reason")?.let { r ->
        meta.put("block_reason_code", r)
        blockReasonLabel(r)?.let { meta.put("block_reason", it) }
      }
      getColString(c, "call_screening_app_name")?.let { meta.put("call_screening_app", it) }
      getColString(c, "call_screening_component_name")?.let { meta.put("call_screening_component", it) }
      getColString(c, "post_dial_digits")?.let { meta.put("post_dial_digits", it) }
      getColInt(c, CallLog.Calls.NEW)?.let { meta.put("is_new", it == 1) }
      getColInt(c, CallLog.Calls.IS_READ)?.let { meta.put("is_read", it == 1) }
      getColLong(c, CallLog.Calls.DATA_USAGE)?.let { if (it > 0L) meta.put("data_usage_bytes", it) }
      getColLong(c, "last_modified")?.let { if (it > 0L) meta.put("last_modified_ms", it) }
      if (prefs.workSimSlot >= 0) meta.put("sim_slot_index", prefs.workSimSlot)
      if (prefs.workSimSubId >= 0) meta.put("sim_subscription_id", prefs.workSimSubId)
      return meta.toString()
    }

    private fun buildDeviceJson(appCtx: Context, prefs: SyncPrefs, store: SyncQueueStore): JSONObject {
      val (qCalls, qRecs) = store.getCounts()
      return JSONObject().apply {
        put("device_id", prefs.deviceId)
        put("device_model", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
        put("android_version", Build.VERSION.RELEASE ?: "")
        put("app_version", prefs.appVersion)
        if (prefs.workSimSlot >= 0) put("work_sim_slot", prefs.workSimSlot)
        if (prefs.workSimLabel.isNotBlank()) put("work_sim_label", prefs.workSimLabel)
        put("recording_enabled", prefs.recordingEnabled)
        put("recording_folder_configured", prefs.recordingTreeUri.isNotBlank())
        put("battery_exempt", isBatteryOptimizationExempt(appCtx))
        put("pending_calls_count", qCalls)
        put("pending_recordings_count", qRecs)
        if (prefs.lastCallAtMs > 0) put("last_call_at", prefs.lastCallAtMs.toString())
        if (prefs.lastError.isNotBlank()) put("last_error", prefs.lastError)
        put("backfill_status", prefs.backfillStatus)
        put("backfill_total", prefs.backfillTotal)
        put("backfill_done", prefs.backfillDone)
        if (prefs.backfillOldestMs > 0L) put("backfill_oldest_at", toIsoUtc(prefs.backfillOldestMs))
        if (prefs.backfillNewestMs > 0L) put("backfill_newest_at", toIsoUtc(prefs.backfillNewestMs))
        put("skipped_sim_count", prefs.skippedSimCount)
        if (prefs.lastSkippedAccountId.isNotBlank()) put("last_skipped_account_id", prefs.lastSkippedAccountId)
      }
    }

    fun executeFullBackfill(
      context: Context,
      onProgress: ((Map<String, Any?>) -> Unit)? = null
    ): Boolean {
      if (isBackfillRunning) return true
      isBackfillRunning = true
      val appCtx = context.applicationContext
      val prefs = SyncPrefs(appCtx)
      val store = SyncQueueStore(appCtx)

      fun emit() {
        onProgress?.invoke(
          mapOf(
            "backfillStatus" to prefs.backfillStatus,
            "backfillTotal" to prefs.backfillTotal,
            "backfillDone" to prefs.backfillDone,
            "backfillInserted" to prefs.backfillInserted,
            "backfillMatched" to prefs.backfillMatched,
            "backfillOldestMs" to prefs.backfillOldestMs.toDouble(),
            "backfillNewestMs" to prefs.backfillNewestMs.toDouble(),
            "backfillCompleted" to prefs.backfillCompleted,
            "backfillCompletedAtMs" to prefs.backfillCompletedAtMs.toDouble()
          )
        )
      }

      try {
        if (prefs.serverUrl.isBlank() || prefs.sessionCookie.isBlank()) {
          prefs.backfillStatus = "error"
          prefs.lastError = "Sign in to DreamDesk before syncing history"
          emit()
          return false
        }

        val hasCallLog = ContextCompat.checkSelfPermission(
          appCtx, Manifest.permission.READ_CALL_LOG
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasCallLog) {
          prefs.backfillStatus = "error"
          prefs.lastError = "Call Log permission required for historical sync"
          emit()
          return false
        }

        prefs.backfillStatus = "scanning"
        prefs.backfillTotal = 0
        prefs.backfillDone = 0
        prefs.backfillInserted = 0
        prefs.backfillMatched = 0
        emit()

        // Query ALL Work-SIM calls available on the device, newest to oldest
        val allCalls = mutableListOf<QueuedCall>()
        var oldestMs = Long.MAX_VALUE
        var newestMs = 0L

        val cursor = appCtx.contentResolver.query(
          CallLog.Calls.CONTENT_URI,
          null,
          null,
          null,
          "${CallLog.Calls.DATE} DESC"
        )

        cursor?.use { c ->
          val idIdx = c.getColumnIndex(CallLog.Calls._ID)
          val numIdx = c.getColumnIndex(CallLog.Calls.NUMBER)
          val typeIdx = c.getColumnIndex(CallLog.Calls.TYPE)
          val dateIdx = c.getColumnIndex(CallLog.Calls.DATE)
          val durIdx = c.getColumnIndex(CallLog.Calls.DURATION)
          val nameIdx = c.getColumnIndex(CallLog.Calls.CACHED_NAME)

          while (c.moveToNext()) {
            // Strict on-device Dual-SIM filter: never read Personal SIM history
            if (!SimMatcher.matchesWorkSim(appCtx, c, prefs, recordSkippedDiag = false)) continue
            val rawNum = if (numIdx >= 0) (c.getString(numIdx) ?: "").trim() else ""
            if (rawNum.isBlank()) continue
            val dateMs = if (dateIdx >= 0) c.getLong(dateIdx) else 0L
            if (dateMs <= 0L) continue

            if (dateMs < oldestMs) oldestMs = dateMs
            if (dateMs > newestMs) newestMs = dateMs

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
            val metaJson = extractCallMetadataJson(c, prefs)

            allCalls.add(
              QueuedCall(
                clientCallId = "cl_${callId}_$dateMs",
                contactNumber = rawNum,
                callType = callType,
                callTimestampMs = dateMs,
                durationSec = durationSec,
                ringSec = null,
                contactName = cachedName,
                simLabel = prefs.workSimLabel.takeIf { it.isNotBlank() },
                expectingRecording = false,
                retryCount = 0,
                metadataJson = metaJson,
                isBackfill = true
              )
            )
          }
        }

        prefs.backfillTotal = allCalls.size
        if (allCalls.isEmpty()) {
          prefs.backfillStatus = "done"
          prefs.backfillCompleted = true
          prefs.backfillCompletedAtMs = System.currentTimeMillis()
          emit()
          return true
        }

        if (oldestMs < Long.MAX_VALUE) prefs.backfillOldestMs = oldestMs
        if (newestMs > 0L) {
          prefs.backfillNewestMs = newestMs
          if (newestMs > store.getLastCallDateMs()) store.setLastCallDateMs(newestMs)
          if (newestMs > prefs.lastCallAtMs) prefs.lastCallAtMs = newestMs
        }
        prefs.backfillStatus = "syncing"
        emit()

        val chunks = allCalls.chunked(BACKFILL_BATCH_SIZE)
        for (chunk in chunks) {
          val payload = JSONObject().apply {
            put("is_backfill", true)
            put("device", buildDeviceJson(appCtx, prefs, store))
            val arr = JSONArray()
            for (call in chunk) {
              arr.put(
                JSONObject().apply {
                  put("client_call_id", call.clientCallId)
                  put("contact_number", call.contactNumber)
                  put("call_type", call.callType)
                  put("call_timestamp_ms", call.callTimestampMs)
                  put("duration_sec", call.durationSec)
                  if (!call.contactName.isNullOrBlank()) put("contact_name", call.contactName)
                  if (!call.simLabel.isNullOrBlank()) put("sim_label", call.simLabel)
                  put("expecting_recording", false)
                  put("is_backfill", true)
                  if (!call.metadataJson.isNullOrBlank()) {
                    try {
                      put("metadata", JSONObject(call.metadataJson))
                    } catch (_: Exception) {}
                  }
                }
              )
            }
            put("calls", arr)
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
              prefs.backfillStatus = "error"
              prefs.lastError = "Session expired — please sign in again"
              emit()
              return false
            }
            if (!res.isSuccessful) {
              prefs.backfillStatus = "error"
              prefs.lastError = "Backfill HTTP ${res.code}"
              emit()
              return false
            }
            val json = if (bodyStr.isNotBlank()) JSONObject(bodyStr) else JSONObject()
            prefs.backfillInserted += json.optInt("synced", 0)
            prefs.backfillMatched += json.optInt("matched", 0)
          }

          prefs.backfillDone += chunk.size
          prefs.lastSyncAtMs = System.currentTimeMillis()
          prefs.lastError = ""
          emit()
        }

        prefs.backfillStatus = "done"
        prefs.backfillCompleted = true
        prefs.backfillCompletedAtMs = System.currentTimeMillis()
        emit()
        return true
      } catch (e: Exception) {
        prefs.backfillStatus = "error"
        prefs.lastError = "Backfill error: ${e.message ?: "unreachable"}"
        emit()
        return false
      } finally {
        isBackfillRunning = false
      }
    }

    fun executeSync(context: Context): Boolean = synchronized(syncLock) {
      val appCtx = context.applicationContext
      val prefs = SyncPrefs(appCtx)
      if (!prefs.enabled || prefs.serverUrl.isBlank() || prefs.sessionCookie.isBlank()) {
        return true
      }

      val store = SyncQueueStore(appCtx)

      // 1. Scan new Work-SIM CallLog entries (or trigger full history backfill once)
      try {
        scanNewWorkSimCalls(appCtx, prefs, store)
      } catch (e: Exception) {
        prefs.lastError = "Scan error: ${e.message ?: "unknown"}"
      }

      // 2. Push pending calls + heartbeat
      val pendingCalls = store.getPendingCalls(100)

      try {
        val payload = JSONObject().apply {
          put("device", buildDeviceJson(appCtx, prefs, store))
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
                if (c.isBackfill) put("is_backfill", true)
                if (!c.metadataJson.isNullOrBlank()) {
                  try {
                    put("metadata", JSONObject(c.metadataJson))
                  } catch (_: Exception) {}
                }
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
                  mimeType = match.mimeType,
                  fileKey = match.fileKey
                )
              } else if (callLogId != null || callHash != null) {
                store.upsertAwaitingRecording(
                  AwaitingRecording(
                    callKey = cid.ifBlank { callHash ?: "cl_${callLogId}_$callEndMs" },
                    callLogId = callLogId,
                    callHash = callHash,
                    contactNumber = orig.contactNumber,
                    contactName = orig.contactName,
                    callEndMs = callEndMs,
                    expiresAtMs = System.currentTimeMillis() + 15L * 60L * 1000L
                  )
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

      // 3. Retry matching recordings that hadn't finished writing on earlier sync passes
      if (prefs.recordingEnabled && prefs.recordingTreeUri.isNotBlank()) {
        for (aw in store.getAwaitingRecordings(25)) {
          val match = RecordingMatcher.findBestMatch(
            appCtx,
            prefs.recordingTreeUri,
            aw.contactNumber,
            aw.contactName,
            aw.callEndMs,
            store
          )
          if (match != null) {
            store.enqueueRecording(
              callLogId = aw.callLogId,
              callHash = aw.callHash,
              fileUri = match.uri,
              fileName = match.fileName,
              mimeType = match.mimeType,
              fileKey = match.fileKey
            )
            store.deleteAwaitingRecording(aw.callKey)
          }
        }
      }

      // 4. Upload pending recordings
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
      val overlappedCursor = if (storedCursor > 10_000L) storedCursor - 10_000L else storedCursor
      val sinceMs = if (overlappedCursor > lookbackFloor) overlappedCursor else lookbackFloor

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
          val metaJson = extractCallMetadataJson(c, prefs)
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
              retryCount = 0,
              metadataJson = metaJson,
              isBackfill = false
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
              store.markFileUploaded(rec.fileKey ?: rec.fileUri)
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
      val builder = OneTimeWorkRequestBuilder<CallSyncWorker>()
      if (delaySeconds > 0L) {
        builder.setInitialDelay(delaySeconds, TimeUnit.SECONDS)
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        builder.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
      }
      WorkManager.getInstance(context.applicationContext)
        .enqueueUniqueWork(uniqueName, ExistingWorkPolicy.REPLACE, builder.build())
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
