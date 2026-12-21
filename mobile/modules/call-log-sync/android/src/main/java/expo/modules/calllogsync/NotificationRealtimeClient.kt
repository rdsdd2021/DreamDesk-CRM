package expo.modules.calllogsync

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class NotificationRealtimeClient(context: Context) {

  private val appContext: Context = context.applicationContext
  private val prefs = SyncPrefs(appContext)

  private val sseClient: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS)
    .writeTimeout(15, TimeUnit.SECONDS)
    .readTimeout(0, TimeUnit.MILLISECONDS)
    .build()

  private val apiClient: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS)
    .writeTimeout(15, TimeUnit.SECONDS)
    .readTimeout(15, TimeUnit.SECONDS)
    .build()

  private val running = AtomicBoolean(false)
  private val fetchLock = Any()

  @Volatile
  private var sseThread: Thread? = null

  @Volatile
  private var activeSseCall: Call? = null

  @Volatile
  private var fallbackScheduler: ScheduledExecutorService? = null

  fun start() {
    if (!running.compareAndSet(false, true)) {
      return
    }

    createNotificationChannel()

    val scheduler = Executors.newSingleThreadScheduledExecutor { runnable ->
      Thread(runnable, "DreamDeskNotifFallback").apply { isDaemon = true }
    }
    fallbackScheduler = scheduler
    scheduler.scheduleWithFixedDelay(
      {
        if (running.get()) {
          try {
            if (prefs.lastNotifiedId < 0L) {
              seedLastNotifiedId()
            } else {
              fetchAndNotify()
            }
          } catch (e: Exception) {
            Log.w(TAG, "Fallback notification poll failed: ${e.message}")
          }
        }
      },
      FALLBACK_INTERVAL_SEC,
      FALLBACK_INTERVAL_SEC,
      TimeUnit.SECONDS
    )

    val thread = Thread({ runSseLoop() }, "DreamDeskNotifSSE").apply {
      isDaemon = true
    }
    sseThread = thread
    thread.start()
  }

  fun stop() {
    if (!running.compareAndSet(true, false)) {
      return
    }
    try {
      activeSseCall?.cancel()
    } catch (_: Exception) {
      // ignore
    }
    activeSseCall = null

    try {
      sseThread?.interrupt()
    } catch (_: Exception) {
      // ignore
    }
    sseThread = null

    try {
      fallbackScheduler?.shutdownNow()
    } catch (_: Exception) {
      // ignore
    }
    fallbackScheduler = null
  }

  private fun runSseLoop() {
    var backoffMs = INITIAL_BACKOFF_MS

    while (running.get() && !Thread.currentThread().isInterrupted) {
      val serverUrl = prefs.serverUrl
      val sessionCookie = prefs.sessionCookie
      if (serverUrl.isBlank() || sessionCookie.isBlank()) {
        break
      }

      try {
        if (prefs.lastNotifiedId < 0L) {
          seedLastNotifiedId()
        }

        val request = Request.Builder()
          .url("$serverUrl/api/sync/events?mode=stream")
          .header("Cookie", sessionCookie)
          .header("Accept", "text/event-stream")
          .header("Cache-Control", "no-cache")
          .get()
          .build()

        val call = sseClient.newCall(request)
        activeSseCall = call

        call.execute().use { response ->
          if (!response.isSuccessful) {
            Log.w(TAG, "SSE stream returned HTTP ${response.code}")
            if (response.code == 401 || response.code == 403) {
              // Auth invalid; back off longer before retrying
              backoffMs = MAX_BACKOFF_MS
            }
          } else {
            val body = response.body
            if (body != null) {
              backoffMs = INITIAL_BACKOFF_MS
              val reader = BufferedReader(InputStreamReader(body.byteStream(), Charsets.UTF_8))
              var currentEvent = ""
              while (running.get() && !Thread.currentThread().isInterrupted) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) {
                  currentEvent = ""
                  continue
                }
                if (line.startsWith("event:")) {
                  currentEvent = line.removePrefix("event:").trim()
                  continue
                }
                if (line.startsWith("data:")) {
                  when (currentEvent) {
                    "connected" -> {
                      if (prefs.lastNotifiedId < 0L) {
                        seedLastNotifiedId()
                      }
                    }
                    "ping" -> {
                      // Keepalive heartbeat; 30s fallback handles periodic checks
                    }
                    else -> {
                      if (prefs.lastNotifiedId < 0L) {
                        seedLastNotifiedId()
                      } else {
                        fetchAndNotify()
                      }
                    }
                  }
                }
              }
            }
          }
        }
      } catch (e: Exception) {
        if (running.get()) {
          Log.w(TAG, "SSE stream disconnected: ${e.message}")
        }
      } finally {
        activeSseCall = null
      }

      if (!running.get() || Thread.currentThread().isInterrupted) {
        break
      }

      try {
        Thread.sleep(backoffMs)
      } catch (_: InterruptedException) {
        break
      }
      backoffMs = (backoffMs * 2).coerceAtMost(MAX_BACKOFF_MS)
    }
  }

  private fun seedLastNotifiedId() {
    synchronized(fetchLock) {
      val serverUrl = prefs.serverUrl
      val sessionCookie = prefs.sessionCookie
      if (serverUrl.isBlank() || sessionCookie.isBlank()) return

      val json = fetchNotificationsJson(serverUrl, sessionCookie, SEED_LIMIT) ?: return
      val arr = json.optJSONArray("notifications") ?: return
      var maxId = prefs.lastNotifiedId.coerceAtLeast(0L)
      for (i in 0 until arr.length()) {
        val item = arr.optJSONObject(i) ?: continue
        val id = item.optLong("id", 0L)
        if (id > maxId) {
          maxId = id
        }
      }
      prefs.lastNotifiedId = maxId.coerceAtLeast(0L)
    }
  }

  private fun fetchAndNotify() {
    synchronized(fetchLock) {
      val serverUrl = prefs.serverUrl
      val sessionCookie = prefs.sessionCookie
      if (serverUrl.isBlank() || sessionCookie.isBlank()) return

      val json = fetchNotificationsJson(serverUrl, sessionCookie, POLL_LIMIT) ?: return
      val arr = json.optJSONArray("notifications") ?: return

      val pending = mutableListOf<NotificationItem>()
      val lastId = prefs.lastNotifiedId.coerceAtLeast(0L)

      for (i in 0 until arr.length()) {
        val item = arr.optJSONObject(i) ?: continue
        val id = item.optLong("id", 0L)
        if (id <= lastId) continue

        val isReadRaw = item.opt("is_read")
        val isUnread = when (isReadRaw) {
          is Boolean -> !isReadRaw
          is Number -> isReadRaw.toInt() == 0
          else -> false
        }
        if (!isUnread) continue

        val title = item.optString("title", "DreamDesk Alert").ifBlank { "DreamDesk Alert" }
        val message = item.optString("message", "")
        pending.add(NotificationItem(id = id, title = title, message = message))
      }

      if (pending.isEmpty()) return

      pending.sortBy { it.id }
      for (notif in pending) {
        if (notif.id > prefs.lastNotifiedId) {
          prefs.lastNotifiedId = notif.id
          postNotification(notif)
        }
      }
    }
  }

  private fun fetchNotificationsJson(
    serverUrl: String,
    sessionCookie: String,
    limit: Int
  ): JSONObject? {
    return try {
      val request = Request.Builder()
        .url("$serverUrl/api/notifications?limit=$limit")
        .header("Cookie", sessionCookie)
        .header("Accept", "application/json")
        .get()
        .build()

      apiClient.newCall(request).execute().use { response ->
        if (!response.isSuccessful) {
          return null
        }
        val bodyStr = response.body?.string() ?: return null
        JSONObject(bodyStr)
      }
    } catch (e: Exception) {
      Log.w(TAG, "Failed to fetch notifications: ${e.message}")
      null
    }
  }

  private fun postNotification(item: NotificationItem) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      val granted = ContextCompat.checkSelfPermission(
        appContext,
        Manifest.permission.POST_NOTIFICATIONS
      ) == PackageManager.PERMISSION_GRANTED
      if (!granted) {
        return
      }
    }

    createNotificationChannel()

    val launchIntent = appContext.packageManager
      .getLaunchIntentForPackage(appContext.packageName)
      ?.apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }

    val pendingIntent = launchIntent?.let {
      PendingIntent.getActivity(
        appContext,
        (item.id % Int.MAX_VALUE).toInt(),
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
    }

    val soundUri = resolveAlertSoundUri()
    val builder = NotificationCompat.Builder(appContext, ALERT_CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle(item.title)
      .setContentText(item.message)
      .setStyle(NotificationCompat.BigTextStyle().bigText(item.message))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setAutoCancel(true)
      .setDefaults(NotificationCompat.DEFAULT_VIBRATE)
      .setSound(soundUri)

    if (pendingIntent != null) {
      builder.setContentIntent(pendingIntent)
    }

    val notificationId = NOTIFICATION_ID_OFFSET + (item.id % 1_000_000L).toInt()
    try {
      NotificationManagerCompat.from(appContext).notify(notificationId, builder.build())
    } catch (e: SecurityException) {
      Log.w(TAG, "Missing POST_NOTIFICATIONS permission: ${e.message}")
    } catch (e: Exception) {
      Log.w(TAG, "Failed to post notification: ${e.message}")
    }
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return
      if (nm.getNotificationChannel(ALERT_CHANNEL_ID) != null) {
        return
      }

      val soundUri = resolveAlertSoundUri()
      val audioAttributes = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_NOTIFICATION)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build()

      val channel = NotificationChannel(
        ALERT_CHANNEL_ID,
        "DreamDesk Alerts",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Real-time DreamDesk CRM alerts and broadcasts"
        enableVibration(true)
        vibrationPattern = longArrayOf(0L, 250L, 150L, 250L)
        setSound(soundUri, audioAttributes)
      }
      nm.createNotificationChannel(channel)
    }
  }

  private fun resolveAlertSoundUri(): Uri {
    val resId = appContext.resources.getIdentifier(
      "dreamdesk_alert",
      "raw",
      appContext.packageName
    )
    return if (resId != 0) {
      Uri.parse("android.resource://${appContext.packageName}/raw/dreamdesk_alert")
    } else {
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    }
  }

  private data class NotificationItem(
    val id: Long,
    val title: String,
    val message: String
  )

  companion object {
    private const val TAG = "DreamDeskNotifClient"
    const val ALERT_CHANNEL_ID = "dreamdesk_alerts_v2"
    private const val NOTIFICATION_ID_OFFSET = 10000
    private const val INITIAL_BACKOFF_MS = 2_000L
    private const val MAX_BACKOFF_MS = 30_000L
    private const val FALLBACK_INTERVAL_SEC = 30L
    private const val SEED_LIMIT = 15
    private const val POLL_LIMIT = 10
  }
}
