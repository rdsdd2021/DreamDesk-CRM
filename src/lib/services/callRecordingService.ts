import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { getDatabase } from "@/lib/db/database";
import { GoogleDriveService } from "@/lib/services/googleDriveService";

const execFileAsync = promisify(execFile);

export const MAX_RECORDING_BYTES = 50 * 1024 * 1024; // 50 MB

const EXT_TO_MIME: Record<string, string> = {
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".amr": "audio/amr",
  ".aac": "audio/aac",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".3gp": "audio/3gpp",
  ".opus": "audio/opus",
  ".webm": "audio/webm",
};

const MIME_TO_EXT: Record<string, string> = {
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/m4a": ".m4a",
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
  "audio/amr": ".amr",
  "audio/aac": ".aac",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/ogg": ".ogg",
  "audio/3gpp": ".3gp",
  "audio/opus": ".opus",
  "audio/webm": ".webm",
};

export interface SaveRecordingResult {
  recordingUrl: string;
  storage: "local" | "gdrive";
  localRelPath: string | null;
  gdriveFileId: string | null;
  mimeType: string;
  warning?: string;
}

export class CallRecordingService {
  static getRecordingsBaseDir(): string {
    return path.join(
      process.env.DATABASE_DIR || path.join(process.cwd(), "data"),
      "call-recordings"
    );
  }

  static resolveSafeLocalPath(relPath: string): string {
    const baseDir = path.resolve(this.getRecordingsBaseDir());
    const resolved = path.resolve(baseDir, relPath.replace(/^[/\\]+/, ""));
    if (!resolved.startsWith(baseDir + path.sep)) {
      throw new Error("Invalid recording path.");
    }
    return resolved;
  }

  static inferExtension(originalFilename?: string | null, mimeType?: string | null): string | null {
    if (originalFilename) {
      const ext = path.extname(originalFilename.trim()).toLowerCase();
      if (EXT_TO_MIME[ext]) return ext;
    }
    if (mimeType) {
      const cleanMime = mimeType.split(";")[0].trim().toLowerCase();
      if (MIME_TO_EXT[cleanMime]) return MIME_TO_EXT[cleanMime];
    }
    return null;
  }

  static mimeForExt(ext: string): string {
    return EXT_TO_MIME[ext.toLowerCase()] || "audio/mp4";
  }

  static async transcodeIfNeeded(absPath: string): Promise<{ absPath: string; ext: string; mime: string }> {
    const ext = path.extname(absPath).toLowerCase();
    if (ext !== ".amr" && ext !== ".3gp") {
      return { absPath, ext, mime: this.mimeForExt(ext) };
    }

    const outPath = absPath.slice(0, -ext.length) + ".m4a";
    try {
      await execFileAsync(
        "ffmpeg",
        ["-y", "-i", absPath, "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", outPath],
        { timeout: 60_000 }
      );
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
        await fs.promises.unlink(absPath).catch(() => {});
        return { absPath: outPath, ext: ".m4a", mime: "audio/mp4" };
      }
    } catch (err: any) {
      console.warn(
        `[CallRecordingService] ffmpeg transcode skipped for ${path.basename(absPath)}:`,
        err?.message || err
      );
    }
    return { absPath, ext, mime: this.mimeForExt(ext) };
  }

  static async saveAndSyncRecording(params: {
    callLogId: number;
    counselorName: string;
    callTimestampIso?: string | null;
    buffer: Buffer;
    originalFilename?: string | null;
    mimeType?: string | null;
  }): Promise<SaveRecordingResult> {
    if (!params.buffer || params.buffer.byteLength === 0) {
      throw new Error("Empty recording file.");
    }
    if (params.buffer.byteLength > MAX_RECORDING_BYTES) {
      throw new Error("Recording file exceeds 50 MB limit.");
    }

    const ext = this.inferExtension(params.originalFilename, params.mimeType);
    if (!ext) {
      throw new Error(
        "Unsupported audio format. Allowed: .m4a, .mp3, .amr, .aac, .wav, .ogg, .3gp, .opus, .webm"
      );
    }

    const ts = params.callTimestampIso ? new Date(params.callTimestampIso) : new Date();
    const monthFolder = Number.isNaN(ts.getTime())
      ? new Date().toISOString().slice(0, 7)
      : ts.toISOString().slice(0, 7);

    const monthDir = path.join(this.getRecordingsBaseDir(), monthFolder);
    await fs.promises.mkdir(monthDir, { recursive: true });

    const shortHash = crypto.randomBytes(4).toString("hex");
    const rawFileName = `${params.callLogId}_${shortHash}${ext}`;
    const rawAbsPath = path.join(monthDir, rawFileName);
    await fs.promises.writeFile(rawAbsPath, params.buffer);

    const finalInfo = await this.transcodeIfNeeded(rawAbsPath);
    const finalFileName = path.basename(finalInfo.absPath);
    const localRelPath = `${monthFolder}/${finalFileName}`;
    const recordingUrl = `/api/callsync/recordings/${params.callLogId}`;

    // Always try Drive immediately when mode === 'gdrive' and connected; otherwise keep local.
    const driveCfg = GoogleDriveService.getRawConfig();
    let storage: "local" | "gdrive" = "local";
    let gdriveFileId: string | null = null;
    let finalLocalRelPath: string | null = localRelPath;
    let warning: string | undefined;

    if (driveCfg.recording_storage_mode === "gdrive" && GoogleDriveService.isConnected()) {
      try {
        const uploaded = await GoogleDriveService.uploadFile({
          filePath: finalInfo.absPath,
          fileName: finalFileName,
          mimeType: finalInfo.mime,
          monthFolder,
          counselorFolder: params.counselorName || "Counselor",
        });
        storage = "gdrive";
        gdriveFileId = uploaded.fileId;
        finalLocalRelPath = null;
        await fs.promises.unlink(finalInfo.absPath).catch(() => {});
      } catch (err: any) {
        warning = `Saved locally (Google Drive upload pending): ${err?.message || "Upload failed"}`;
        console.warn(`[CallRecordingService] Drive upload deferred for call ${params.callLogId}:`, warning);
      }
    }

    return {
      recordingUrl,
      storage,
      localRelPath: finalLocalRelPath,
      gdriveFileId,
      mimeType: finalInfo.mime,
      warning,
    };
  }

  static async retryPendingDriveUploads(limit = 20): Promise<{ uploaded: number; failed: number }> {
    const driveCfg = GoogleDriveService.getRawConfig();
    if (driveCfg.recording_storage_mode !== "gdrive" || !GoogleDriveService.isConnected()) {
      return { uploaded: 0, failed: 0 };
    }

    const db = getDatabase();
    const rows = db
      .prepare(
        `SELECT l.id, l.recording_local_path, l.recording_mime, l.call_timestamp,
                COALESCE(u.name, l.caller_name, 'Counselor') AS counselor_name
         FROM callsync_logs l
         LEFT JOIN users u ON l.user_id = u.id
         WHERE l.recording_storage = 'local'
           AND l.recording_local_path IS NOT NULL
         ORDER BY l.id ASC
         LIMIT ?`
      )
      .all(limit) as any[];

    let uploaded = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        const absPath = this.resolveSafeLocalPath(row.recording_local_path);
        if (!fs.existsSync(absPath)) {
          failed++;
          continue;
        }
        const monthFolder = String(row.recording_local_path).split(/[/\\]/)[0] || new Date().toISOString().slice(0, 7);
        const fileName = path.basename(absPath);
        const mimeType = row.recording_mime || this.mimeForExt(path.extname(fileName));

        const res = await GoogleDriveService.uploadFile({
          filePath: absPath,
          fileName,
          mimeType,
          monthFolder,
          counselorFolder: row.counselor_name || "Counselor",
        });

        db.prepare(
          `UPDATE callsync_logs
           SET recording_storage = 'gdrive',
               recording_gdrive_file_id = ?,
               recording_local_path = NULL,
               recording_status = 'uploaded'
           WHERE id = ?`
        ).run(res.fileId, row.id);

        await fs.promises.unlink(absPath).catch(() => {});
        uploaded++;
      } catch (err: any) {
        failed++;
        console.warn(`[CallRecordingService] Retry Drive upload failed for call ${row.id}:`, err?.message || err);
      }
    }

    return { uploaded, failed };
  }

  static async pruneExpiredRecordings(): Promise<{ pruned: number }> {
    const driveCfg = GoogleDriveService.getRawConfig();
    if (!driveCfg.recording_retention_days || driveCfg.recording_retention_days <= 0) {
      return { pruned: 0 };
    }

    const db = getDatabase();
    const cutoffIso = new Date(
      Date.now() - driveCfg.recording_retention_days * 86400 * 1000
    ).toISOString();

    const rows = db
      .prepare(
        `SELECT id, recording_storage, recording_local_path, recording_gdrive_file_id
         FROM callsync_logs
         WHERE recording_status = 'uploaded'
           AND recording_storage IN ('local', 'gdrive')
           AND call_timestamp < ?
         LIMIT 200`
      )
      .all(cutoffIso) as any[];

    let pruned = 0;
    for (const row of rows) {
      try {
        if (row.recording_storage === "local" && row.recording_local_path) {
          const absPath = this.resolveSafeLocalPath(row.recording_local_path);
          if (fs.existsSync(absPath)) {
            await fs.promises.unlink(absPath).catch(() => {});
          }
        } else if (row.recording_storage === "gdrive" && row.recording_gdrive_file_id) {
          if (GoogleDriveService.isConnected()) {
            await GoogleDriveService.deleteFile(row.recording_gdrive_file_id);
          }
        }

        db.prepare(
          `UPDATE callsync_logs
           SET recording_url = NULL,
               recording_local_path = NULL,
               recording_gdrive_file_id = NULL,
               recording_status = 'expired'
           WHERE id = ?`
        ).run(row.id);
        pruned++;
      } catch {
        // continue pruning remaining rows
      }
    }

    return { pruned };
  }
}
