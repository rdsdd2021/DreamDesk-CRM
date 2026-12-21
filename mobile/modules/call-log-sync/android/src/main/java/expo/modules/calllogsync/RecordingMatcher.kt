package expo.modules.calllogsync

import android.content.Context
import android.net.Uri
import androidx.documentfile.provider.DocumentFile
import kotlin.math.abs

data class MatchedRecording(
  val uri: String,
  val fileName: String,
  val mimeType: String,
  val fileKey: String
)

object RecordingMatcher {
  private val ALLOWED_EXTS = setOf("m4a", "mp3", "amr", "aac", "wav", "ogg", "3gp", "opus")

  private fun mimeForExt(ext: String): String = when (ext.lowercase()) {
    "m4a" -> "audio/mp4"
    "mp3" -> "audio/mpeg"
    "amr" -> "audio/amr"
    "aac" -> "audio/aac"
    "wav" -> "audio/wav"
    "ogg" -> "audio/ogg"
    "3gp" -> "audio/3gpp"
    "opus" -> "audio/opus"
    else -> "audio/mp4"
  }

  fun findBestMatch(
    context: Context,
    treeUriStr: String,
    contactNumber: String,
    contactName: String?,
    callEndMs: Long,
    store: SyncQueueStore
  ): MatchedRecording? {
    if (treeUriStr.isBlank()) return null

    val treeUri = try {
      Uri.parse(treeUriStr)
    } catch (_: Exception) {
      return null
    }

    val root = DocumentFile.fromTreeUri(context, treeUri) ?: return null
    if (!root.exists() || !root.canRead()) return null

    val filesToCheck = mutableListOf<DocumentFile>()
    collectAudioCandidateFiles(root, depth = 0, maxDepth = 2, out = filesToCheck)

    val digits = contactNumber.replace(Regex("[^0-9]"), "")
    val last10 = if (digits.length >= 10) digits.takeLast(10) else digits
    val last7 = if (digits.length >= 7) digits.takeLast(7) else digits
    val normName = (contactName ?: "").lowercase().replace(Regex("[^a-z0-9]"), "")

    val minModMs = callEndMs - 15_000L
    val maxModMs = callEndMs + 90_000L

    var bestScore = Double.NEGATIVE_INFINITY
    var bestMatch: MatchedRecording? = null

    for (file in filesToCheck) {
      val name = file.name ?: continue
      val ext = name.substringAfterLast('.', "").lowercase()
      if (ext !in ALLOWED_EXTS) continue

      val size = file.length()
      if (size <= 1024L) continue

      val modMs = file.lastModified()
      if (modMs < minModMs || modMs > maxModMs) continue

      val fileKey = "${name}_${size}_${modMs}"
      if (store.isFileUploaded(fileKey)) continue

      val nameDigits = name.replace(Regex("[^0-9]"), "")
      val normFileName = name.lowercase().replace(Regex("[^a-z0-9]"), "")

      var score = -abs(modMs - callEndMs) / 1000.0
      var hasIdentityMatch = false
      if (last10.length >= 10 && nameDigits.contains(last10)) {
        score += 100.0
        hasIdentityMatch = true
      } else if (last7.length >= 7 && nameDigits.contains(last7)) {
        score += 70.0
        hasIdentityMatch = true
      }
      if (normName.length >= 3 && normFileName.contains(normName)) {
        score += 40.0
        hasIdentityMatch = true
      }

      // If filename omits both number and contact name (common in some 3rd-party recorders),
      // only allow a tight timestamp match within ±20s of call end.
      if (!hasIdentityMatch && abs(modMs - callEndMs) > 20_000L) {
        continue
      }

      if (score > bestScore) {
        bestScore = score
        bestMatch = MatchedRecording(
          uri = file.uri.toString(),
          fileName = name,
          mimeType = file.type ?: mimeForExt(ext),
          fileKey = fileKey
        )
      }
    }

    return bestMatch
  }

  private fun collectAudioCandidateFiles(
    dir: DocumentFile,
    depth: Int,
    maxDepth: Int,
    out: MutableList<DocumentFile>
  ) {
    val children = try {
      dir.listFiles()
    } catch (_: Exception) {
      return
    }
    for (child in children) {
      if (child.isFile) {
        out.add(child)
      } else if (child.isDirectory && depth < maxDepth) {
        collectAudioCandidateFiles(child, depth + 1, maxDepth, out)
      }
    }
  }
}
