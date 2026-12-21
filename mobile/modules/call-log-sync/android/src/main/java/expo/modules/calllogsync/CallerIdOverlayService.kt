package expo.modules.calllogsync

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.text.TextUtils
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

class CallerIdOverlayService : Service() {

  private var windowManager: WindowManager? = null
  private var overlayView: View? = null
  private var layoutParams: WindowManager.LayoutParams? = null

  private lateinit var headerTitleView: TextView
  private lateinit var phoneTextView: TextView
  private lateinit var detailsContainer: LinearLayout
  private lateinit var leadNameView: TextView
  private lateinit var leadMetaView: TextView
  private lateinit var pillsRow: LinearLayout
  private lateinit var stagePillView: TextView
  private lateinit var dispositionPillView: TextView
  private lateinit var contextInfoView: TextView
  private lateinit var activitySnippetView: TextView
  private lateinit var actionRow: LinearLayout
  private lateinit var primaryActionButton: TextView

  private val mainHandler = Handler(Looper.getMainLooper())
  private val httpClient: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(4, TimeUnit.SECONDS)
    .readTimeout(4, TimeUnit.SECONDS)
    .build()

  private var activeCall: Call? = null
  private var lookupSeq: Long = 0L
  @Volatile
  private var isServiceDestroyed = false

  override fun onCreate() {
    super.onCreate()
    windowManager = getSystemService(Context.WINDOW_SERVICE) as? WindowManager
    createChannel()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val incomingNumber = intent?.getStringExtra(EXTRA_INCOMING_NUMBER)?.trim().orEmpty()
    startForegroundCompat(incomingNumber.ifBlank { null })

    if (incomingNumber.isBlank()) {
      stopSelf()
      return START_NOT_STICKY
    }

    activeCall?.cancel()
    activeCall = null
    lookupSeq += 1L
    val currentSeq = lookupSeq

    ensureOverlayAttached()
    showLoadingState(incomingNumber)
    lookupLead(incomingNumber, currentSeq)

    return START_NOT_STICKY
  }

  override fun onDestroy() {
    isServiceDestroyed = true
    activeCall?.cancel()
    activeCall = null
    mainHandler.removeCallbacksAndMessages(null)
    removeOverlayView()
    httpClient.dispatcher.executorService.shutdown()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun startForegroundCompat(incomingNumber: String?) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val text = if (incomingNumber != null) {
      "Incoming call: $incomingNumber"
    } else {
      "Identifying incoming call..."
    }
    val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("DreamDesk Caller ID")
      .setContentText(text)
      .setSmallIcon(android.R.drawable.stat_sys_phone_call)
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_CALL)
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
  }

  private fun createChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      val channel = NotificationChannel(
        CHANNEL_ID,
        "DreamDesk Caller ID",
        NotificationManager.IMPORTANCE_LOW
      ).apply {
        description = "Shows DreamDesk lead details on incoming calls"
        setShowBadge(false)
      }
      nm.createNotificationChannel(channel)
    }
  }

  private fun ensureOverlayAttached() {
    if (overlayView != null) return
    val wm = windowManager ?: return

    val root = buildOverlayView()
    val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    } else {
      @Suppress("DEPRECATION")
      WindowManager.LayoutParams.TYPE_PHONE
    }

    @Suppress("DEPRECATION")
    val flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
      WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED

    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.WRAP_CONTENT,
      overlayType,
      flags,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
      y = 140
    }

    try {
      wm.addView(root, params)
      overlayView = root
      layoutParams = params
    } catch (_: Exception) {
      overlayView = null
      layoutParams = null
      stopSelf()
    }
  }

  private fun removeOverlayView() {
    val view = overlayView ?: return
    try {
      windowManager?.removeViewImmediate(view)
    } catch (_: Exception) {
      try {
        windowManager?.removeView(view)
      } catch (_: Exception) {
      }
    } finally {
      overlayView = null
      layoutParams = null
    }
  }

  private fun buildOverlayView(): View {
    val wrapper = FrameLayout(this).apply {
      setPadding(dp(14), 0, dp(14), 0)
    }

    val cardBg = GradientDrawable().apply {
      setColor(Color.parseColor("#F20F172A"))
      cornerRadius = dp(16).toFloat()
      setStroke(dp(1), Color.parseColor("#334155"))
    }

    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      background = cardBg
      elevation = dp(12).toFloat()
      setPadding(dp(16), dp(14), dp(16), dp(14))
    }

    // Draggable header
    val header = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      setPadding(0, 0, 0, dp(6))
    }

    var initialY = 0
    var initialTouchY = 0f
    header.setOnTouchListener { v, event ->
      val lp = layoutParams ?: return@setOnTouchListener false
      val view = overlayView ?: return@setOnTouchListener false
      when (event.actionMasked) {
        MotionEvent.ACTION_DOWN -> {
          initialY = lp.y
          initialTouchY = event.rawY
          true
        }
        MotionEvent.ACTION_MOVE -> {
          lp.y = initialY + (event.rawY - initialTouchY).toInt()
          try {
            windowManager?.updateViewLayout(view, lp)
          } catch (_: Exception) {
          }
          true
        }
        MotionEvent.ACTION_UP -> {
          v.performClick()
          true
        }
        else -> false
      }
    }

    val badgeDot = View(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.parseColor("#6366F1"))
      }
    }
    header.addView(badgeDot, LinearLayout.LayoutParams(dp(8), dp(8)).apply {
      marginEnd = dp(8)
    })

    headerTitleView = TextView(this).apply {
      text = "Looking up caller in DreamDesk..."
      setTextColor(Color.parseColor("#CBD5E1"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      typeface = Typeface.DEFAULT_BOLD
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    header.addView(headerTitleView, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))

    val closeBtn = TextView(this).apply {
      text = "✕"
      setTextColor(Color.parseColor("#94A3B8"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(dp(10), dp(2), dp(4), dp(2))
      setOnClickListener { stopSelf() }
    }
    header.addView(closeBtn)
    card.addView(header)

    phoneTextView = TextView(this).apply {
      setTextColor(Color.parseColor("#94A3B8"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      setPadding(0, 0, 0, dp(4))
    }
    card.addView(phoneTextView)

    detailsContainer = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      visibility = View.GONE
      setPadding(0, dp(4), 0, 0)
    }

    leadNameView = TextView(this).apply {
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
      typeface = Typeface.DEFAULT_BOLD
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    detailsContainer.addView(leadNameView)

    leadMetaView = TextView(this).apply {
      setTextColor(Color.parseColor("#A5B4FC"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      setPadding(0, dp(2), 0, 0)
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    detailsContainer.addView(leadMetaView)

    pillsRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      setPadding(0, dp(8), 0, 0)
    }
    stagePillView = createPillView("#1E293B", "#38BDF8")
    dispositionPillView = createPillView("#1E293B", "#34D399")
    pillsRow.addView(stagePillView, LinearLayout.LayoutParams(
      LinearLayout.LayoutParams.WRAP_CONTENT,
      LinearLayout.LayoutParams.WRAP_CONTENT
    ).apply { marginEnd = dp(6) })
    pillsRow.addView(dispositionPillView)
    detailsContainer.addView(pillsRow)

    contextInfoView = TextView(this).apply {
      setTextColor(Color.parseColor("#CBD5E1"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      setPadding(0, dp(8), 0, 0)
      maxLines = 1
      ellipsize = TextUtils.TruncateAt.END
    }
    detailsContainer.addView(contextInfoView)

    activitySnippetView = TextView(this).apply {
      setTextColor(Color.parseColor("#94A3B8"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      setPadding(0, dp(4), 0, 0)
      maxLines = 2
      ellipsize = TextUtils.TruncateAt.END
    }
    detailsContainer.addView(activitySnippetView)

    card.addView(detailsContainer)

    actionRow = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.END
      visibility = View.GONE
      setPadding(0, dp(12), 0, 0)
    }

    primaryActionButton = TextView(this).apply {
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(dp(16), dp(8), dp(16), dp(8))
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#4F46E5"))
        cornerRadius = dp(10).toFloat()
      }
    }
    actionRow.addView(primaryActionButton)
    card.addView(actionRow)

    wrapper.addView(card, FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.MATCH_PARENT,
      FrameLayout.LayoutParams.WRAP_CONTENT
    ))
    return wrapper
  }

  private fun createPillView(bgHex: String, textHex: String): TextView {
    return TextView(this).apply {
      setTextColor(Color.parseColor(textHex))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
      typeface = Typeface.DEFAULT_BOLD
      setPadding(dp(8), dp(3), dp(8), dp(3))
      background = GradientDrawable().apply {
        setColor(Color.parseColor(bgHex))
        cornerRadius = dp(999).toFloat()
        setStroke(dp(1), Color.parseColor("#334155"))
      }
    }
  }

  private fun showLoadingState(incomingNumber: String) {
    headerTitleView.text = "Looking up caller in DreamDesk..."
    phoneTextView.text = incomingNumber
    phoneTextView.visibility = View.VISIBLE
    detailsContainer.visibility = View.GONE
    actionRow.visibility = View.GONE
  }

  private fun showLeadState(incomingNumber: String, json: JSONObject) {
    val lead = json.optJSONObject("lead")
    val leadId = lead?.optInt("id", -1) ?: -1
    val name = optNonEmpty(lead, "name") ?: "Unknown Lead"
    val leadCode = optNonEmpty(lead, "lead_code")
    val stage = optNonEmpty(lead, "stage_name") ?: optNonEmpty(lead, "status")
    val disposition = optNonEmpty(lead, "disposition_name")
    val campaign = optNonEmpty(lead, "campaign_name")
    val assignedTo = optNonEmpty(lead, "assigned_user_name") ?: optNonEmpty(lead, "assigned_to_name")
    val matchedLabel = optNonEmpty(json, "matched_label")

    val firstActivity = json.optJSONArray("activities")?.optJSONObject(0)
    val snippet = optNonEmpty(firstActivity, "description")
      ?: optNonEmpty(firstActivity, "title")
      ?: optNonEmpty(firstActivity, "activity_type")

    headerTitleView.text = "DreamDesk Caller ID"
    phoneTextView.text = incomingNumber
    phoneTextView.visibility = View.VISIBLE

    leadNameView.text = name

    val metaParts = listOfNotNull(leadCode, matchedLabel)
    if (metaParts.isNotEmpty()) {
      leadMetaView.text = metaParts.joinToString(" • ")
      leadMetaView.visibility = View.VISIBLE
    } else {
      leadMetaView.visibility = View.GONE
    }

    var hasAnyPill = false
    if (stage != null) {
      stagePillView.text = stage
      stagePillView.visibility = View.VISIBLE
      hasAnyPill = true
    } else {
      stagePillView.visibility = View.GONE
    }

    if (disposition != null) {
      dispositionPillView.text = disposition
      dispositionPillView.visibility = View.VISIBLE
      hasAnyPill = true
    } else {
      dispositionPillView.visibility = View.GONE
    }
    pillsRow.visibility = if (hasAnyPill) View.VISIBLE else View.GONE

    val contextParts = listOfNotNull(campaign, assignedTo)
    if (contextParts.isNotEmpty()) {
      contextInfoView.text = contextParts.joinToString(" • ")
      contextInfoView.visibility = View.VISIBLE
    } else {
      contextInfoView.visibility = View.GONE
    }

    if (snippet != null) {
      activitySnippetView.text = snippet
      activitySnippetView.visibility = View.VISIBLE
    } else {
      activitySnippetView.visibility = View.GONE
    }

    detailsContainer.visibility = View.VISIBLE

    primaryActionButton.text = "Open Lead"
    primaryActionButton.background = GradientDrawable().apply {
      setColor(Color.parseColor("#4F46E5"))
      cornerRadius = dp(10).toFloat()
    }
    primaryActionButton.setOnClickListener {
      openLead(leadId)
    }
    actionRow.visibility = View.VISIBLE
  }

  private fun showUnknownState(incomingNumber: String) {
    headerTitleView.text = "Unknown Caller (Not in DreamDesk)"
    phoneTextView.text = incomingNumber
    phoneTextView.visibility = View.VISIBLE
    detailsContainer.visibility = View.GONE

    primaryActionButton.text = "Dismiss"
    primaryActionButton.background = GradientDrawable().apply {
      setColor(Color.parseColor("#334155"))
      cornerRadius = dp(10).toFloat()
    }
    primaryActionButton.setOnClickListener {
      stopSelf()
    }
    actionRow.visibility = View.VISIBLE
  }

  private fun openLead(leadId: Int) {
    val deepLinkUri = if (leadId > 0) {
      Uri.parse("dreamdesk://lead/$leadId")
    } else {
      Uri.parse("dreamdesk://")
    }
    val intent = Intent(Intent.ACTION_VIEW, deepLinkUri).apply {
      setPackage(packageName)
      addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_SINGLE_TOP or
          Intent.FLAG_ACTIVITY_CLEAR_TOP
      )
    }
    try {
      startActivity(intent)
    } catch (_: Exception) {
      val fallback = packageManager.getLaunchIntentForPackage(packageName)?.apply {
        addFlags(
          Intent.FLAG_ACTIVITY_NEW_TASK or
            Intent.FLAG_ACTIVITY_SINGLE_TOP or
            Intent.FLAG_ACTIVITY_CLEAR_TOP
        )
      }
      if (fallback != null) {
        try {
          startActivity(fallback)
        } catch (_: Exception) {
        }
      }
    }
    stopSelf()
  }

  private fun lookupLead(incomingNumber: String, seq: Long) {
    val prefs = SyncPrefs(this)
    val serverUrl = prefs.serverUrl
    val sessionCookie = prefs.sessionCookie
    if (serverUrl.isBlank() || sessionCookie.isBlank()) {
      mainHandler.post {
        if (!isServiceDestroyed && seq == lookupSeq) {
          showUnknownState(incomingNumber)
        }
      }
      return
    }

    val encodedPhone = URLEncoder.encode(incomingNumber, "UTF-8")
    val url = "$serverUrl/api/leads/by-phone?phone=$encodedPhone"
    val request = Request.Builder()
      .url(url)
      .header("Cookie", sessionCookie)
      .header("Accept", "application/json")
      .get()
      .build()

    val call = httpClient.newCall(request)
    activeCall = call
    call.enqueue(object : Callback {
      override fun onFailure(call: Call, e: IOException) {
        if (call.isCanceled()) return
        mainHandler.post {
          if (!isServiceDestroyed && seq == lookupSeq) {
            showUnknownState(incomingNumber)
          }
        }
      }

      override fun onResponse(call: Call, response: Response) {
        response.use { res ->
          if (!res.isSuccessful) {
            mainHandler.post {
              if (!isServiceDestroyed && seq == lookupSeq) {
                showUnknownState(incomingNumber)
              }
            }
            return
          }
          val bodyStr = res.body?.string().orEmpty()
          val json = try {
            JSONObject(bodyStr)
          } catch (_: Exception) {
            null
          }
          mainHandler.post {
            if (!isServiceDestroyed && seq == lookupSeq) {
              if (json != null && json.optJSONObject("lead") != null) {
                showLeadState(incomingNumber, json)
              } else {
                showUnknownState(incomingNumber)
              }
            }
          }
        }
      }
    })
  }

  private fun optNonEmpty(obj: JSONObject?, key: String): String? {
    if (obj == null || obj.isNull(key)) return null
    val value = obj.optString(key, "").trim()
    return if (value.isBlank() || value == "null") null else value
  }

  private fun dp(value: Int): Int {
    return (value * resources.displayMetrics.density).toInt()
  }

  companion object {
    const val EXTRA_INCOMING_NUMBER = "incoming_number"
    private const val CHANNEL_ID = "dreamdesk_caller_id_channel"
    private const val NOTIFICATION_ID = 4110
  }
}
