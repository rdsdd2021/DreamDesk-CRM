package expo.modules.calllogsync

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.database.Cursor
import android.provider.CallLog
import android.telecom.TelecomManager
import android.telephony.SubscriptionManager
import androidx.core.content.ContextCompat

data class SimInfo(
  val slotIndex: Int,
  val subscriptionId: Int,
  val iccId: String,
  val carrierName: String,
  val displayName: String,
  val number: String
)

data class RecentAccountInfo(
  val accountId: String,
  val component: String,
  val sampleNumber: String,
  val lastCallMs: Long,
  val callCount: Int
)

object SimMatcher {

  private val EXTRA_SIM_COLUMNS = listOf("simid", "subscription_id", "sub_id", "phone_account_id")
  private val VOIP_KEYWORDS = listOf("tachyon", "duo", "meet", "whatsapp", "telegram", "skype", "viber")

  fun isVoipAccount(componentName: String?): Boolean {
    if (componentName.isNullOrBlank()) return false
    val lower = componentName.trim().lowercase()
    return VOIP_KEYWORDS.any { lower.contains(it) }
  }

  internal fun getActiveSimList(context: Context): List<SimInfo> {
    val sims = mutableListOf<SimInfo>()

    val hasPhoneState = ContextCompat.checkSelfPermission(
      context, Manifest.permission.READ_PHONE_STATE
    ) == PackageManager.PERMISSION_GRANTED

    if (hasPhoneState) {
      try {
        val sm = context.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
        val list = sm?.activeSubscriptionInfoList.orEmpty()
        for (info in list) {
          val carrier = (info.carrierName?.toString() ?: "").trim()
          val display = (info.displayName?.toString() ?: "").trim()
          val icc = (info.iccId ?: "").trim()
          val num = try {
            (info.number ?: "").trim()
          } catch (_: SecurityException) {
            ""
          }
          sims.add(
            SimInfo(
              slotIndex = info.simSlotIndex,
              subscriptionId = info.subscriptionId,
              iccId = icc,
              carrierName = carrier.ifBlank { display.ifBlank { "SIM ${info.simSlotIndex + 1}" } },
              displayName = display.ifBlank { "SIM ${info.simSlotIndex + 1}" },
              number = num
            )
          )
        }
      } catch (_: SecurityException) {
        // Permission denied or restricted
      } catch (_: Exception) {
        // Ignore vendor quirk
      }
    }

    return sims.sortedBy { it.slotIndex }
  }

  private data class AccBuilder(
    val accountId: String,
    var component: String,
    var sampleNumber: String,
    var lastCallMs: Long,
    var callCount: Int
  )

  fun getRecentAccounts(context: Context): List<RecentAccountInfo> {
    val hasCallLog = ContextCompat.checkSelfPermission(
      context, Manifest.permission.READ_CALL_LOG
    ) == PackageManager.PERMISSION_GRANTED

    if (!hasCallLog) return emptyList()

    val grouped = linkedMapOf<String, AccBuilder>()
    try {
      val cursor = context.contentResolver.query(
        CallLog.Calls.CONTENT_URI,
        null,
        null,
        null,
        "${CallLog.Calls.DATE} DESC"
      )
      cursor?.use { c ->
        var cellularScanned = 0
        var totalScanned = 0
        val acctIdx = c.getColumnIndex(CallLog.Calls.PHONE_ACCOUNT_ID)
        val compIdx = c.getColumnIndex(CallLog.Calls.PHONE_ACCOUNT_COMPONENT_NAME)
        val numIdx = c.getColumnIndex(CallLog.Calls.NUMBER)
        val dateIdx = c.getColumnIndex(CallLog.Calls.DATE)
        while (c.moveToNext() && cellularScanned < 50 && totalScanned < 500) {
          totalScanned++
          val comp = if (compIdx >= 0) c.getString(compIdx)?.trim() ?: "" else ""
          if (isVoipAccount(comp)) continue

          cellularScanned++
          val acctId = if (acctIdx >= 0) c.getString(acctIdx)?.trim() ?: "" else ""
          if (acctId.isBlank()) continue

          val number = if (numIdx >= 0) c.getString(numIdx)?.trim() ?: "" else ""
          val dateMs = if (dateIdx >= 0) c.getLong(dateIdx) else 0L

          val existing = grouped[acctId]
          if (existing == null) {
            grouped[acctId] = AccBuilder(
              accountId = acctId,
              component = comp,
              sampleNumber = number,
              lastCallMs = dateMs,
              callCount = 1
            )
          } else {
            existing.callCount++
            if (existing.component.isBlank() && comp.isNotBlank()) existing.component = comp
            if (existing.sampleNumber.isBlank() && number.isNotBlank()) existing.sampleNumber = number
            if (dateMs > existing.lastCallMs) existing.lastCallMs = dateMs
          }
        }
      }
    } catch (_: Exception) {
      // ignore
    }

    return grouped.values
      .map {
        RecentAccountInfo(
          accountId = it.accountId,
          component = it.component,
          sampleNumber = it.sampleNumber,
          lastCallMs = it.lastCallMs,
          callCount = it.callCount
        )
      }
      .sortedByDescending { it.lastCallMs }
  }

  fun getActiveSims(context: Context): Pair<List<SimInfo>, List<String>> {
    val sims = getActiveSimList(context)
    val recentAccountIds = getRecentAccounts(context).map { it.accountId }
    return Pair(sims, recentAccountIds)
  }

  private fun normalizeIcc(raw: String): String {
    return raw.trim().uppercase().trimEnd('F')
  }

  /**
   * Strict fail-closed Dual-SIM gate:
   * On devices with >= 2 active SIMs and a configured Work SIM, any call that does not
   * positively match the Work SIM is dropped on-device.
   */
  fun matchesWorkSim(
    context: Context,
    cursor: Cursor,
    prefs: SyncPrefs,
    recordSkippedDiag: Boolean = true
  ): Boolean {
    // Always reject non-cellular VoIP calls first without polluting skippedSimCount.
    val compIdx = cursor.getColumnIndex(CallLog.Calls.PHONE_ACCOUNT_COMPONENT_NAME)
    val compName = if (compIdx >= 0) cursor.getString(compIdx) else null
    if (isVoipAccount(compName)) {
      return false
    }

    if (!prefs.hasWorkSimConfigured()) {
      return true
    }

    val sims = getActiveSimList(context)
    val isDualSim = sims.size >= 2
    val otherActiveSubIds = sims
      .filter { sim ->
        if (prefs.workSimSubId >= 0) sim.subscriptionId != prefs.workSimSubId
        else sim.slotIndex != prefs.workSimSlot
      }
      .map { it.subscriptionId.toString() }
      .toSet()

    val candidates = mutableListOf<String>()
    for (colName in EXTRA_SIM_COLUMNS) {
      val idx = cursor.getColumnIndex(colName)
      if (idx >= 0) {
        val valStr = cursor.getString(idx)?.trim()
        if (!valStr.isNullOrBlank()) {
          candidates.add(valStr)
        }
      }
    }

    if (candidates.isEmpty()) {
      // Single-SIM fallback allowed; dual-SIM fails closed so personal SIM calls never leak.
      if (isDualSim) {
        if (recordSkippedDiag) recordSkipped(prefs, "<empty>")
        return false
      }
      return true
    }

    val targetAccountId = prefs.workSimAccountId.trim()
    val targetSubId = if (prefs.workSimSubId >= 0) prefs.workSimSubId.toString() else ""
    val targetIcc = normalizeIcc(prefs.workSimIccId)
    val targetSlot = if (prefs.workSimSlot >= 0) prefs.workSimSlot.toString() else ""
    val rawLabelCandidates = linkedSetOf<String>()
    if (prefs.workSimRawLabel.isNotBlank()) rawLabelCandidates.add(prefs.workSimRawLabel.trim())
    if (prefs.workSimLabel.isNotBlank()) {
      rawLabelCandidates.add(prefs.workSimLabel.trim())
      val afterDot = prefs.workSimLabel.substringAfter("·", "").trim()
      if (afterDot.isNotBlank()) rawLabelCandidates.add(afterDot)
    }

    for (raw in candidates) {
      val normRaw = normalizeIcc(raw)

      // 1. Calibrated exact PHONE_ACCOUNT_ID match (works across all 17 OEMs)
      if (targetAccountId.isNotEmpty() && raw.equals(targetAccountId, ignoreCase = true)) {
        return true
      }

      // 2. Direct subscriptionId match
      if (targetSubId.isNotEmpty() && raw == targetSubId) {
        return true
      }

      // 3. ICCID match (handling trailing 'F' padding on some GSM SIMs)
      if (targetIcc.length >= 10 && normRaw.length >= 10) {
        if (normRaw == targetIcc || normRaw.contains(targetIcc) || targetIcc.contains(normRaw)) {
          return true
        }
      }

      // 4. Some OEMs write slot index "0" / "1" directly in PHONE_ACCOUNT_ID or simid.
      // Avoid collision when another active SIM's subscriptionId equals targetSlot.
      if (targetSlot.isNotEmpty() && ((raw == targetSlot && raw !in otherActiveSubIds) || raw.equals("SIM${prefs.workSimSlot + 1}", ignoreCase = true))) {
        return true
      }

      // 5. Fallback substring match when subId is embedded in a composite Telecom account ID
      if (targetSubId.isNotEmpty() && (raw.contains("sub_$targetSubId") || raw.contains("subId=$targetSubId"))) {
        return true
      }
    }

    // 6. TelecomManager PhoneAccount check as last resort
    var telecomAcctId: String? = null
    try {
      val acctIdx = cursor.getColumnIndex(CallLog.Calls.PHONE_ACCOUNT_ID)
      val acctId = if (acctIdx >= 0) cursor.getString(acctIdx)?.trim() else null
      telecomAcctId = acctId
      if (!acctId.isNullOrBlank()) {
        val tm = context.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager
        val accounts = tm?.callCapablePhoneAccounts.orEmpty()
        for (handle in accounts) {
          if (handle.id.equals(acctId, ignoreCase = true)) {
            val pa = tm?.getPhoneAccount(handle)
            val label = pa?.label?.toString()?.trim() ?: ""
            val shortDesc = pa?.shortDescription?.toString()?.trim() ?: ""
            val matchedLabel = rawLabelCandidates.any { target ->
              (label.isNotBlank() && (label.equals(target, ignoreCase = true) || label.contains(target, ignoreCase = true) || target.contains(label, ignoreCase = true))) ||
                (shortDesc.isNotBlank() && (shortDesc.equals(target, ignoreCase = true) || shortDesc.contains(target, ignoreCase = true)))
            }
            if (matchedLabel) {
              return true
            }
          }
        }
      }
    } catch (_: SecurityException) {
      // ignore
    } catch (_: Exception) {
      // ignore
    }

    if (recordSkippedDiag) {
      recordSkipped(prefs, telecomAcctId?.takeIf { it.isNotBlank() } ?: candidates.firstOrNull() ?: "<unknown>")
    }
    return false
  }

  private fun recordSkipped(prefs: SyncPrefs, accountId: String) {
    try {
      prefs.skippedSimCount = (prefs.skippedSimCount + 1).coerceAtMost(999_999)
      prefs.lastSkippedAccountId = accountId
      prefs.lastSkippedAtMs = System.currentTimeMillis()
    } catch (_: Exception) {
      // ignore
    }
  }
}
