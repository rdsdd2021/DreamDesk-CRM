import fs from "fs";
import crypto from "crypto";
import { getDatabase } from "@/lib/db/database";
import { maskKey } from "@/lib/utils/callAnalytics";

export type RecordingStorageMode = "local" | "gdrive";

export interface GoogleDriveRawConfig {
  recording_storage_mode: RecordingStorageMode;
  recording_retention_days: number;
  gdrive_client_id: string;
  gdrive_client_secret: string;
  gdrive_refresh_token: string;
  gdrive_account_email: string | null;
  gdrive_root_folder_id: string | null;
  gdrive_root_folder_name: string;
  gdrive_connected_at: string | null;
}

export interface GoogleDrivePublicConfig {
  recording_storage_mode: RecordingStorageMode;
  recording_retention_days: number;
  gdrive_client_id: string;
  has_client_secret: boolean;
  gdrive_client_secret_masked: string;
  gdrive_connected: boolean;
  gdrive_account_email: string | null;
  gdrive_root_folder_id: string | null;
  gdrive_root_folder_name: string;
  gdrive_connected_at: string | null;
}

interface TokenCache {
  token: string;
  expiresAtMs: number;
}

const g = globalThis as unknown as {
  __ddGdriveTokenCache?: TokenCache | null;
  __ddGdriveFolderCache?: Map<string, string>;
};

function getFolderCache(): Map<string, string> {
  if (!g.__ddGdriveFolderCache) {
    g.__ddGdriveFolderCache = new Map<string, string>();
  }
  return g.__ddGdriveFolderCache;
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function sanitizeFolderName(name: string): string {
  return name.replace(/[\\/\0<>:"|?*]/g, "_").trim() || "Uncategorized";
}

export class GoogleDriveService {
  static getRawConfig(): GoogleDriveRawConfig {
    const db = getDatabase();
    const row = db
      .prepare(
        `SELECT recording_storage_mode, recording_retention_days,
                gdrive_client_id, gdrive_client_secret, gdrive_refresh_token,
                gdrive_account_email, gdrive_root_folder_id, gdrive_root_folder_name,
                gdrive_connected_at
         FROM callsync_settings WHERE id = 1`
      )
      .get() as any;

    const mode: RecordingStorageMode =
      row?.recording_storage_mode === "gdrive" ? "gdrive" : "local";

    return {
      recording_storage_mode: mode,
      recording_retention_days: Math.max(0, Number(row?.recording_retention_days || 0)),
      gdrive_client_id: String(row?.gdrive_client_id || process.env.GOOGLE_DRIVE_CLIENT_ID || "").trim(),
      gdrive_client_secret: String(
        row?.gdrive_client_secret || process.env.GOOGLE_DRIVE_CLIENT_SECRET || ""
      ).trim(),
      gdrive_refresh_token: String(row?.gdrive_refresh_token || "").trim(),
      gdrive_account_email: row?.gdrive_account_email || null,
      gdrive_root_folder_id: row?.gdrive_root_folder_id || null,
      gdrive_root_folder_name:
        String(row?.gdrive_root_folder_name || "DreamDesk Call Recordings").trim() ||
        "DreamDesk Call Recordings",
      gdrive_connected_at: row?.gdrive_connected_at || null,
    };
  }

  static getPublicConfig(): GoogleDrivePublicConfig {
    const raw = this.getRawConfig();
    return {
      recording_storage_mode: raw.recording_storage_mode,
      recording_retention_days: raw.recording_retention_days,
      gdrive_client_id: raw.gdrive_client_id,
      has_client_secret: Boolean(raw.gdrive_client_secret),
      gdrive_client_secret_masked: maskKey(raw.gdrive_client_secret),
      gdrive_connected: Boolean(
        raw.gdrive_client_id && raw.gdrive_client_secret && raw.gdrive_refresh_token
      ),
      gdrive_account_email: raw.gdrive_account_email,
      gdrive_root_folder_id: raw.gdrive_root_folder_id,
      gdrive_root_folder_name: raw.gdrive_root_folder_name,
      gdrive_connected_at: raw.gdrive_connected_at,
    };
  }

  static isConnected(): boolean {
    const raw = this.getRawConfig();
    return Boolean(raw.gdrive_client_id && raw.gdrive_client_secret && raw.gdrive_refresh_token);
  }

  static saveConfig(input: Partial<{
    recording_storage_mode: RecordingStorageMode;
    recording_retention_days: number;
    gdrive_client_id: string;
    gdrive_client_secret: string;
    gdrive_root_folder_name: string;
  }>): GoogleDrivePublicConfig {
    const db = getDatabase();
    const existing = this.getRawConfig();

    const mode: RecordingStorageMode =
      input.recording_storage_mode !== undefined
        ? input.recording_storage_mode === "gdrive"
          ? "gdrive"
          : "local"
        : existing.recording_storage_mode;

    const retentionDays =
      input.recording_retention_days !== undefined
        ? Math.max(0, Math.min(3650, Math.floor(Number(input.recording_retention_days) || 0)))
        : existing.recording_retention_days;

    const clientId =
      input.gdrive_client_id !== undefined
        ? String(input.gdrive_client_id).trim()
        : existing.gdrive_client_id;

    let clientSecret = existing.gdrive_client_secret;
    if (input.gdrive_client_secret !== undefined) {
      const trimmed = String(input.gdrive_client_secret).trim();
      if (trimmed && !trimmed.includes("••••")) {
        clientSecret = trimmed;
      }
    }

    const folderName =
      input.gdrive_root_folder_name !== undefined
        ? sanitizeFolderName(String(input.gdrive_root_folder_name))
        : existing.gdrive_root_folder_name;

    const resetRootFolderId = folderName !== existing.gdrive_root_folder_name;

    db.prepare("INSERT OR IGNORE INTO callsync_settings (id) VALUES (1)").run();
    db.prepare(
      `UPDATE callsync_settings
       SET recording_storage_mode = ?,
           recording_retention_days = ?,
           gdrive_client_id = ?,
           gdrive_client_secret = ?,
           gdrive_root_folder_name = ?,
           gdrive_root_folder_id = CASE WHEN ? = 1 THEN NULL ELSE gdrive_root_folder_id END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = 1`
    ).run(
      mode,
      retentionDays,
      clientId || null,
      clientSecret || null,
      folderName,
      resetRootFolderId ? 1 : 0
    );

    if (resetRootFolderId) {
      getFolderCache().clear();
    }
    if (clientId !== existing.gdrive_client_id || clientSecret !== existing.gdrive_client_secret) {
      g.__ddGdriveTokenCache = null;
    }

    return this.getPublicConfig();
  }

  static getRedirectUri(origin: string): string {
    const envRedirect = process.env.GOOGLE_DRIVE_REDIRECT_URI?.trim();
    if (envRedirect) return envRedirect;
    return `${origin.replace(/\/+$/, "")}/api/callsync/gdrive/callback`;
  }

  static buildAuthUrl(origin: string, state: string): string {
    const raw = this.getRawConfig();
    if (!raw.gdrive_client_id || !raw.gdrive_client_secret) {
      throw new Error("Save Google Drive Client ID and Client Secret first.");
    }
    const redirectUri = this.getRedirectUri(origin);
    const params = new URLSearchParams({
      client_id: raw.gdrive_client_id,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "https://www.googleapis.com/auth/drive.file",
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  static async exchangeCodeForTokens(code: string, redirectUri: string): Promise<GoogleDrivePublicConfig> {
    const raw = this.getRawConfig();
    if (!raw.gdrive_client_id || !raw.gdrive_client_secret) {
      throw new Error("Google Drive Client ID / Secret are not configured.");
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: raw.gdrive_client_id,
        client_secret: raw.gdrive_client_secret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }).toString(),
    });

    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenJson?.access_token) {
      throw new Error(
        tokenJson?.error_description || tokenJson?.error || "Failed to exchange Google OAuth code."
      );
    }

    const refreshToken = String(tokenJson.refresh_token || raw.gdrive_refresh_token || "").trim();
    if (!refreshToken) {
      throw new Error(
        "Google did not return a refresh token. Please revoke existing access in Google Account settings and reconnect."
      );
    }

    g.__ddGdriveTokenCache = {
      token: String(tokenJson.access_token),
      expiresAtMs: Date.now() + Math.max(60, Number(tokenJson.expires_in || 3600) - 60) * 1000,
    };

    let accountEmail: string | null = raw.gdrive_account_email;
    try {
      const aboutRes = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      });
      if (aboutRes.ok) {
        const aboutJson = await aboutRes.json().catch(() => ({}));
        if (aboutJson?.user?.emailAddress) {
          accountEmail = String(aboutJson.user.emailAddress);
        }
      }
    } catch {
      // non-fatal
    }

    const db = getDatabase();
    db.prepare(
      `UPDATE callsync_settings
       SET gdrive_refresh_token = ?,
           gdrive_account_email = ?,
           gdrive_connected_at = CURRENT_TIMESTAMP,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = 1`
    ).run(refreshToken, accountEmail);

    getFolderCache().clear();

    try {
      const rootFolderId = await this.findOrCreateFolder(raw.gdrive_root_folder_name, null);
      db.prepare("UPDATE callsync_settings SET gdrive_root_folder_id = ? WHERE id = 1").run(rootFolderId);
    } catch {
      // Will be created lazily on first upload
    }

    return this.getPublicConfig();
  }

  static disconnect(): GoogleDrivePublicConfig {
    const db = getDatabase();
    db.prepare(
      `UPDATE callsync_settings
       SET gdrive_refresh_token = NULL,
           gdrive_account_email = NULL,
           gdrive_root_folder_id = NULL,
           gdrive_connected_at = NULL,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = 1`
    ).run();
    g.__ddGdriveTokenCache = null;
    getFolderCache().clear();
    return this.getPublicConfig();
  }

  static async getAccessToken(): Promise<string> {
    if (g.__ddGdriveTokenCache && g.__ddGdriveTokenCache.expiresAtMs > Date.now()) {
      return g.__ddGdriveTokenCache.token;
    }

    const raw = this.getRawConfig();
    if (!raw.gdrive_client_id || !raw.gdrive_client_secret || !raw.gdrive_refresh_token) {
      throw new Error("Google Drive is not connected.");
    }

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: raw.gdrive_client_id,
        client_secret: raw.gdrive_client_secret,
        refresh_token: raw.gdrive_refresh_token,
        grant_type: "refresh_token",
      }).toString(),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.access_token) {
      throw new Error(json?.error_description || json?.error || "Failed to refresh Google Drive token.");
    }

    const token = String(json.access_token);
    g.__ddGdriveTokenCache = {
      token,
      expiresAtMs: Date.now() + Math.max(60, Number(json.expires_in || 3600) - 60) * 1000,
    };
    return token;
  }

  static async findOrCreateFolder(name: string, parentId?: string | null): Promise<string> {
    const cleanName = sanitizeFolderName(name);
    const cacheKey = `${parentId || "ROOT"}::${cleanName}`;
    const cache = getFolderCache();
    const cached = cache.get(cacheKey);
    if (cached) return cached;

    const token = await this.getAccessToken();
    const parentClause = parentId ? ` and '${escapeDriveQueryValue(parentId)}' in parents` : "";
    const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQueryValue(
      cleanName
    )}' and trashed = false${parentClause}`;

    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      q
    )}&fields=files(id,name)&pageSize=5`;

    const searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (searchRes.ok) {
      const searchJson = await searchRes.json().catch(() => ({}));
      const foundId = searchJson?.files?.[0]?.id;
      if (foundId) {
        cache.set(cacheKey, String(foundId));
        return String(foundId);
      }
    }

    const createRes = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: cleanName,
        mimeType: "application/vnd.google-apps.folder",
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });

    const createJson = await createRes.json().catch(() => ({}));
    if (!createRes.ok || !createJson?.id) {
      throw new Error(
        createJson?.error?.message || `Failed to create Google Drive folder "${cleanName}".`
      );
    }

    const id = String(createJson.id);
    cache.set(cacheKey, id);
    return id;
  }

  static async ensureFolderHierarchy(monthFolder: string, counselorFolder: string): Promise<string> {
    const raw = this.getRawConfig();
    let rootId = raw.gdrive_root_folder_id;
    if (!rootId) {
      rootId = await this.findOrCreateFolder(raw.gdrive_root_folder_name, null);
      getDatabase()
        .prepare("UPDATE callsync_settings SET gdrive_root_folder_id = ? WHERE id = 1")
        .run(rootId);
    }
    const monthId = await this.findOrCreateFolder(monthFolder, rootId);
    return this.findOrCreateFolder(counselorFolder, monthId);
  }

  static async uploadFile(params: {
    filePath: string;
    fileName: string;
    mimeType: string;
    monthFolder: string;
    counselorFolder: string;
  }): Promise<{ fileId: string; size: number }> {
    const folderId = await this.ensureFolderHierarchy(params.monthFolder, params.counselorFolder);
    const token = await this.getAccessToken();
    const fileBuf = await fs.promises.readFile(params.filePath);

    const boundary = `dd_${crypto.randomBytes(12).toString("hex")}`;
    const metadataPart = JSON.stringify({
      name: params.fileName,
      parents: [folderId],
    });

    const prefix = Buffer.from(
      `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${metadataPart}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: ${params.mimeType || "application/octet-stream"}\r\n\r\n`,
      "utf8"
    );
    const suffix = Buffer.from(`\r\n--${boundary}--`, "utf8");
    const body = Buffer.concat([prefix, fileBuf, suffix]);

    const res = await fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,mimeType",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": `multipart/related; boundary=${boundary}`,
          "Content-Length": String(body.byteLength),
        },
        body: new Uint8Array(body),
      }
    );

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.id) {
      throw new Error(json?.error?.message || "Google Drive file upload failed.");
    }

    return {
      fileId: String(json.id),
      size: Number(json.size || fileBuf.byteLength),
    };
  }

  static async fetchFileRange(fileId: string, rangeHeader?: string | null): Promise<Response> {
    const token = await this.getAccessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (rangeHeader) {
      headers["Range"] = rangeHeader;
    }
    return fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers }
    );
  }

  static async deleteFile(fileId: string): Promise<void> {
    const token = await this.getAccessToken();
    await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
}
