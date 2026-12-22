package expo.modules.calllogsync

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class QueuedCall(
  val clientCallId: String,
  val contactNumber: String,
  val callType: String,
  val callTimestampMs: Long,
  val durationSec: Int,
  val ringSec: Int?,
  val contactName: String?,
  val simLabel: String?,
  val expectingRecording: Boolean,
  val retryCount: Int,
  val metadataJson: String? = null,
  val isBackfill: Boolean = false
)

data class QueuedRecording(
  val id: Long,
  val callLogId: Long?,
  val callHash: String?,
  val fileUri: String,
  val fileName: String,
  val mimeType: String,
  val fileKey: String?,
  val retryCount: Int
)

data class AwaitingRecording(
  val callKey: String,
  val callLogId: Long?,
  val callHash: String?,
  val contactNumber: String,
  val contactName: String?,
  val callEndMs: Long,
  val expiresAtMs: Long
)

class SyncQueueStore(context: Context) :
  SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION) {

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS pending_calls (
        client_call_id TEXT PRIMARY KEY,
        contact_number TEXT NOT NULL,
        call_type TEXT NOT NULL,
        call_timestamp_ms INTEGER NOT NULL,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        ring_sec INTEGER,
        contact_name TEXT,
        sim_label TEXT,
        expecting_recording INTEGER NOT NULL DEFAULT 0,
        retry_count INTEGER NOT NULL DEFAULT 0,
        next_retry_at INTEGER NOT NULL DEFAULT 0,
        metadata_json TEXT,
        is_backfill INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )

    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS pending_recordings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        call_log_id INTEGER,
        call_hash TEXT,
        file_uri TEXT NOT NULL UNIQUE,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_key TEXT,
        retry_count INTEGER NOT NULL DEFAULT 0,
        next_retry_at INTEGER NOT NULL DEFAULT 0
      )
      """.trimIndent()
    )

    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS awaiting_recordings (
        call_key TEXT PRIMARY KEY,
        call_log_id INTEGER,
        call_hash TEXT,
        contact_number TEXT NOT NULL,
        contact_name TEXT,
        call_end_ms INTEGER NOT NULL,
        expires_at_ms INTEGER NOT NULL
      )
      """.trimIndent()
    )

    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS uploaded_files (
        file_key TEXT PRIMARY KEY,
        uploaded_at INTEGER NOT NULL
      )
      """.trimIndent()
    )

    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS sync_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
      """.trimIndent()
    )
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    if (oldVersion < 2) {
      try {
        db.execSQL("ALTER TABLE pending_calls ADD COLUMN metadata_json TEXT")
      } catch (_: Exception) {}
      try {
        db.execSQL("ALTER TABLE pending_calls ADD COLUMN is_backfill INTEGER NOT NULL DEFAULT 0")
      } catch (_: Exception) {}
    }
    if (oldVersion < 3) {
      try {
        db.execSQL("ALTER TABLE pending_recordings ADD COLUMN file_key TEXT")
      } catch (_: Exception) {}
      try {
        db.execSQL(
          """
          CREATE TABLE IF NOT EXISTS awaiting_recordings (
            call_key TEXT PRIMARY KEY,
            call_log_id INTEGER,
            call_hash TEXT,
            contact_number TEXT NOT NULL,
            contact_name TEXT,
            call_end_ms INTEGER NOT NULL,
            expires_at_ms INTEGER NOT NULL
          )
          """.trimIndent()
        )
      } catch (_: Exception) {}
    }
  }

  fun enqueueCall(call: QueuedCall) {
    val cv = ContentValues().apply {
      put("client_call_id", call.clientCallId)
      put("contact_number", call.contactNumber)
      put("call_type", call.callType)
      put("call_timestamp_ms", call.callTimestampMs)
      put("duration_sec", call.durationSec)
      if (call.ringSec != null) put("ring_sec", call.ringSec) else putNull("ring_sec")
      if (!call.contactName.isNullOrBlank()) put("contact_name", call.contactName) else putNull("contact_name")
      if (!call.simLabel.isNullOrBlank()) put("sim_label", call.simLabel) else putNull("sim_label")
      put("expecting_recording", if (call.expectingRecording) 1 else 0)
      if (!call.metadataJson.isNullOrBlank()) put("metadata_json", call.metadataJson) else putNull("metadata_json")
      put("is_backfill", if (call.isBackfill) 1 else 0)
    }
    writableDatabase.insertWithOnConflict("pending_calls", null, cv, SQLiteDatabase.CONFLICT_IGNORE)
  }

  fun getPendingCalls(limit: Int = 50): List<QueuedCall> {
    val now = System.currentTimeMillis()
    val list = mutableListOf<QueuedCall>()
    val cursor = readableDatabase.rawQuery(
      """
      SELECT client_call_id, contact_number, call_type, call_timestamp_ms, duration_sec,
             ring_sec, contact_name, sim_label, expecting_recording, retry_count,
             metadata_json, is_backfill
      FROM pending_calls
      WHERE next_retry_at <= ?
      ORDER BY call_timestamp_ms DESC
      LIMIT ?
      """.trimIndent(),
      arrayOf(now.toString(), limit.toString())
    )
    cursor.use { c ->
      while (c.moveToNext()) {
        list.add(
          QueuedCall(
            clientCallId = c.getString(0),
            contactNumber = c.getString(1),
            callType = c.getString(2),
            callTimestampMs = c.getLong(3),
            durationSec = c.getInt(4),
            ringSec = if (c.isNull(5)) null else c.getInt(5),
            contactName = if (c.isNull(6)) null else c.getString(6),
            simLabel = if (c.isNull(7)) null else c.getString(7),
            expectingRecording = c.getInt(8) == 1,
            retryCount = c.getInt(9),
            metadataJson = if (c.isNull(10)) null else c.getString(10),
            isBackfill = if (c.isNull(11)) false else c.getInt(11) == 1
          )
        )
      }
    }
    return list
  }

  fun deletePendingCalls(ids: List<String>) {
    if (ids.isEmpty()) return
    val placeholders = ids.joinToString(",") { "?" }
    writableDatabase.delete("pending_calls", "client_call_id IN ($placeholders)", ids.toTypedArray())
  }

  fun bumpCallRetries(ids: List<String>) {
    val now = System.currentTimeMillis()
    for (id in ids) {
      writableDatabase.execSQL(
        "UPDATE pending_calls SET retry_count = retry_count + 1, next_retry_at = ? WHERE client_call_id = ?",
        arrayOf(now + 15_000L, id)
      )
    }
  }

  fun enqueueRecording(
    callLogId: Long?,
    callHash: String?,
    fileUri: String,
    fileName: String,
    mimeType: String,
    fileKey: String? = null
  ) {
    val cv = ContentValues().apply {
      if (callLogId != null && callLogId > 0) put("call_log_id", callLogId) else putNull("call_log_id")
      if (!callHash.isNullOrBlank()) put("call_hash", callHash) else putNull("call_hash")
      put("file_uri", fileUri)
      put("file_name", fileName)
      put("mime_type", mimeType)
      if (!fileKey.isNullOrBlank()) put("file_key", fileKey) else putNull("file_key")
    }
    writableDatabase.insertWithOnConflict(
      "pending_recordings",
      null,
      cv,
      SQLiteDatabase.CONFLICT_IGNORE
    )
  }

  fun getPendingRecordings(limit: Int = 10): List<QueuedRecording> {
    val now = System.currentTimeMillis()
    val list = mutableListOf<QueuedRecording>()
    val cursor = readableDatabase.rawQuery(
      """
      SELECT id, call_log_id, call_hash, file_uri, file_name, mime_type, file_key, retry_count
      FROM pending_recordings
      WHERE next_retry_at <= ?
      ORDER BY id ASC
      LIMIT ?
      """.trimIndent(),
      arrayOf(now.toString(), limit.toString())
    )
    cursor.use { c ->
      while (c.moveToNext()) {
        list.add(
          QueuedRecording(
            id = c.getLong(0),
            callLogId = if (c.isNull(1)) null else c.getLong(1),
            callHash = if (c.isNull(2)) null else c.getString(2),
            fileUri = c.getString(3),
            fileName = c.getString(4),
            mimeType = c.getString(5),
            fileKey = if (c.isNull(6)) null else c.getString(6),
            retryCount = c.getInt(7)
          )
        )
      }
    }
    return list
  }

  fun upsertAwaitingRecording(item: AwaitingRecording) {
    val cv = ContentValues().apply {
      put("call_key", item.callKey)
      if (item.callLogId != null && item.callLogId > 0) put("call_log_id", item.callLogId) else putNull("call_log_id")
      if (!item.callHash.isNullOrBlank()) put("call_hash", item.callHash) else putNull("call_hash")
      put("contact_number", item.contactNumber)
      if (!item.contactName.isNullOrBlank()) put("contact_name", item.contactName) else putNull("contact_name")
      put("call_end_ms", item.callEndMs)
      put("expires_at_ms", item.expiresAtMs)
    }
    writableDatabase.insertWithOnConflict("awaiting_recordings", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
  }

  fun getAwaitingRecordings(limit: Int = 25): List<AwaitingRecording> {
    val now = System.currentTimeMillis()
    writableDatabase.delete("awaiting_recordings", "expires_at_ms <= ?", arrayOf(now.toString()))
    val list = mutableListOf<AwaitingRecording>()
    val cursor = readableDatabase.rawQuery(
      """
      SELECT call_key, call_log_id, call_hash, contact_number, contact_name, call_end_ms, expires_at_ms
      FROM awaiting_recordings
      WHERE expires_at_ms > ?
      ORDER BY call_end_ms DESC
      LIMIT ?
      """.trimIndent(),
      arrayOf(now.toString(), limit.toString())
    )
    cursor.use { c ->
      while (c.moveToNext()) {
        list.add(
          AwaitingRecording(
            callKey = c.getString(0),
            callLogId = if (c.isNull(1)) null else c.getLong(1),
            callHash = if (c.isNull(2)) null else c.getString(2),
            contactNumber = c.getString(3),
            contactName = if (c.isNull(4)) null else c.getString(4),
            callEndMs = c.getLong(5),
            expiresAtMs = c.getLong(6)
          )
        )
      }
    }
    return list
  }

  fun deleteAwaitingRecording(callKey: String) {
    writableDatabase.delete("awaiting_recordings", "call_key = ?", arrayOf(callKey))
  }

  fun deletePendingRecording(id: Long) {
    writableDatabase.delete("pending_recordings", "id = ?", arrayOf(id.toString()))
  }

  fun bumpRecordingRetry(id: Long) {
    val now = System.currentTimeMillis()
    writableDatabase.execSQL(
      "UPDATE pending_recordings SET retry_count = retry_count + 1, next_retry_at = ? WHERE id = ?",
      arrayOf(now + 120_000L, id)
    )
  }

  fun isFileUploaded(fileKey: String): Boolean {
    val cursor = readableDatabase.rawQuery(
      "SELECT 1 FROM uploaded_files WHERE file_key = ? LIMIT 1",
      arrayOf(fileKey)
    )
    cursor.use { return it.moveToFirst() }
  }

  fun markFileUploaded(fileKey: String) {
    val cv = ContentValues().apply {
      put("file_key", fileKey)
      put("uploaded_at", System.currentTimeMillis())
    }
    writableDatabase.insertWithOnConflict("uploaded_files", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
  }

  fun getCounts(): Pair<Int, Int> {
    var calls = 0
    var recs = 0
    readableDatabase.rawQuery("SELECT COUNT(*) FROM pending_calls", null).use {
      if (it.moveToFirst()) calls = it.getInt(0)
    }
    readableDatabase.rawQuery("SELECT COUNT(*) FROM pending_recordings", null).use {
      if (it.moveToFirst()) recs = it.getInt(0)
    }
    return Pair(calls, recs)
  }

  fun getLastCallDateMs(): Long {
    readableDatabase.rawQuery(
      "SELECT value FROM sync_meta WHERE key = 'last_call_date_ms' LIMIT 1",
      null
    ).use {
      if (it.moveToFirst()) {
        return it.getString(0).toLongOrNull() ?: 0L
      }
    }
    return 0L
  }

  fun setLastCallDateMs(ms: Long) {
    val cv = ContentValues().apply {
      put("key", "last_call_date_ms")
      put("value", ms.toString())
    }
    writableDatabase.insertWithOnConflict("sync_meta", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
  }

  companion object {
    private const val DB_NAME = "dreamdesk_callsync_queue.db"
    private const val DB_VERSION = 3
  }
}
