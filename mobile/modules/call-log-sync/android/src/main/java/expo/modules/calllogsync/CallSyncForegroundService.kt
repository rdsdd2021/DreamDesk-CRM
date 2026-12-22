package expo.modules.calllogsync

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.database.ContentObserver
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.CallLog
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class CallSyncForegroundService : Service() {

  private var notificationClient: NotificationRealtimeClient? = null
  private val syncExecutor = Executors.newSingleThreadScheduledExecutor()
  private var callLogObserver: ContentObserver? = null
  private var lastObserverTriggerMs: Long = 0L

  override fun onCreate() {
    super.onCreate()
    createChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val prefs = SyncPrefs(this)
    val hasAuth = prefs.serverUrl.isNotBlank() && prefs.sessionCookie.isNotBlank()
    if (!prefs.enabled && prefs.sessionCookie.isBlank()) {
      notificationClient?.stop()
      stopSelf()
      return START_NOT_STICKY
    }

    val simLabel = prefs.workSimLabel.ifBlank { "Work SIM" }
    val title = if (prefs.enabled) "DreamDesk Call Sync Active" else "DreamDesk Alerts Active"
    val text = if (prefs.enabled) {
      "Syncing $simLabel calls & recordings"
    } else {
      "Listening for live alerts (Call sync paused)"
    }

    val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(text)
      .setSmallIcon(android.R.drawable.stat_sys_phone_call)
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(
        NOTIFICATION_ID,
        notification,
        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
      )
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    if (prefs.enabled && hasAuth) {
      CallSyncWorker.schedulePeriodic(this)
      registerCallLogObserver()
    } else {
      unregisterCallLogObserver()
    }

    if (hasAuth) {
      if (notificationClient == null) {
        notificationClient = NotificationRealtimeClient(this)
      }
      notificationClient?.start()
    } else {
      notificationClient?.stop()
    }

    if (intent?.action == ACTION_SYNC_AFTER_CALL && prefs.enabled && hasAuth) {
      syncExecutor.schedule({ CallSyncWorker.executeSync(applicationContext) }, 2000L, TimeUnit.MILLISECONDS)
      syncExecutor.schedule({ CallSyncWorker.executeSync(applicationContext) }, 10000L, TimeUnit.MILLISECONDS)
      syncExecutor.schedule({ CallSyncWorker.executeSync(applicationContext) }, 28000L, TimeUnit.MILLISECONDS)
    }

    return START_STICKY
  }

  private fun registerCallLogObserver() {
    if (callLogObserver != null) return
    val granted = ContextCompat.checkSelfPermission(
      this, Manifest.permission.READ_CALL_LOG
    ) == PackageManager.PERMISSION_GRANTED
    if (!granted) return
    try {
      val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
        override fun onChange(selfChange: Boolean) {
          super.onChange(selfChange)
          val now = System.currentTimeMillis()
          if (now - lastObserverTriggerMs < 1500L) return
          lastObserverTriggerMs = now
          syncExecutor.schedule({ CallSyncWorker.executeSync(applicationContext) }, 800L, TimeUnit.MILLISECONDS)
          syncExecutor.schedule({ CallSyncWorker.executeSync(applicationContext) }, 15000L, TimeUnit.MILLISECONDS)
        }
      }
      contentResolver.registerContentObserver(CallLog.Calls.CONTENT_URI, true, observer)
      callLogObserver = observer
    } catch (_: Exception) {}
  }

  private fun unregisterCallLogObserver() {
    callLogObserver?.let {
      try {
        contentResolver.unregisterContentObserver(it)
      } catch (_: Exception) {}
    }
    callLogObserver = null
  }

  override fun onDestroy() {
    unregisterCallLogObserver()
    notificationClient?.stop()
    notificationClient = null
    syncExecutor.shutdownNow()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun createChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      val channel = NotificationChannel(
        CHANNEL_ID,
        "DreamDesk Call Sync",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Keeps Work-SIM call log and recording sync active in the background"
        setShowBadge(false)
      }
      nm.createNotificationChannel(channel)
    }
  }

  companion object {
    private const val CHANNEL_ID = "dreamdesk_callsync_channel"
    private const val NOTIFICATION_ID = 4109
    private const val ACTION_SYNC_AFTER_CALL = "expo.modules.calllogsync.ACTION_SYNC_AFTER_CALL"

    fun start(context: Context) {
      try {
        val intent = Intent(context.applicationContext, CallSyncForegroundService::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.applicationContext.startForegroundService(intent)
        } else {
          context.applicationContext.startService(intent)
        }
      } catch (_: Exception) {
        // Android 12+ background start restriction fallback
      }
    }

    fun triggerPostCallSync(context: Context) {
      try {
        val intent = Intent(context.applicationContext, CallSyncForegroundService::class.java).apply {
          action = ACTION_SYNC_AFTER_CALL
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.applicationContext.startForegroundService(intent)
        } else {
          context.applicationContext.startService(intent)
        }
      } catch (_: Exception) {
        // Fallback to WorkManager if background start fails
      }
    }

    fun stop(context: Context) {
      try {
        val intent = Intent(context.applicationContext, CallSyncForegroundService::class.java)
        context.applicationContext.stopService(intent)
      } catch (_: Exception) {
        // ignore
      }
    }
  }
}
