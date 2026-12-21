export interface EvolutionConfig {
  apiUrl: string;
  apiKey: string;
  instance: string;
}

function cleanBaseUrl(url: string): string {
  return String(url || "").trim().replace(/\/+$/, "");
}

export const EvolutionWhatsappAdapter = {
  async request(cfg: EvolutionConfig, path: string, init?: RequestInit) {
    const base = cleanBaseUrl(cfg.apiUrl);
    if (!base || !cfg.apiKey || !cfg.instance) {
      throw new Error("Evolution API URL, API Key, and Instance Name are required.");
    }
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.apiKey,
        ...(init?.headers || {}),
      },
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  },

  async getConnectionState(cfg: EvolutionConfig): Promise<{
    state: "open" | "connecting" | "close" | "not_found";
    raw?: any;
  }> {
    const res = await this.request(
      cfg,
      `/instance/connectionState/${encodeURIComponent(cfg.instance)}`
    );
    if (res.status === 404) return { state: "not_found", raw: res.json };
    const st = String(
      res.json?.instance?.state || res.json?.state || "close"
    ).toLowerCase();
    if (st === "open") return { state: "open", raw: res.json };
    if (st === "connecting") return { state: "connecting", raw: res.json };
    return { state: "close", raw: res.json };
  },

  async createOrGetQr(cfg: EvolutionConfig): Promise<{
    state: string;
    qrBase64?: string | null;
    pairingCode?: string | null;
    message?: string;
  }> {
    const current = await this.getConnectionState(cfg);
    if (current.state === "open") {
      return { state: "open", message: "WhatsApp is already connected." };
    }

    if (current.state === "not_found") {
      const created = await this.request(cfg, `/instance/create`, {
        method: "POST",
        body: JSON.stringify({
          instanceName: cfg.instance,
          qrcode: true,
          integration: "WHATSAPP-BAILEYS",
        }),
      });
      if (!created.ok) {
        throw new Error(
          created.json?.response?.message?.[0] ||
            created.json?.message ||
            `Failed to create Evolution instance (HTTP ${created.status})`
        );
      }
      const qr = created.json?.qrcode?.base64 || created.json?.base64 || null;
      if (qr) {
        return {
          state: "connecting",
          qrBase64: qr,
          pairingCode: created.json?.qrcode?.pairingCode || null,
          message: "Scan the QR code with WhatsApp → Linked Devices.",
        };
      }
    }

    const conn = await this.request(
      cfg,
      `/instance/connect/${encodeURIComponent(cfg.instance)}`
    );
    if (!conn.ok) {
      throw new Error(
        conn.json?.message || `Failed to fetch QR code (HTTP ${conn.status})`
      );
    }
    const qrBase64 = conn.json?.base64 || conn.json?.qrcode?.base64 || null;
    const pairingCode = conn.json?.pairingCode || null;
    return {
      state: qrBase64 ? "connecting" : conn.json?.instance?.state || "connecting",
      qrBase64,
      pairingCode,
      message: qrBase64
        ? "Scan the QR code with WhatsApp → Linked Devices."
        : "Connecting instance...",
    };
  },

  async setWebhook(cfg: EvolutionConfig, webhookUrl: string) {
    const cleanUrl = String(webhookUrl || "").trim();
    if (!cleanUrl.startsWith("http")) {
      throw new Error("Valid Webhook URL is required.");
    }
    const res = await this.request(
      cfg,
      `/webhook/set/${encodeURIComponent(cfg.instance)}`,
      {
        method: "POST",
        body: JSON.stringify({
          webhook: {
            enabled: true,
            url: cleanUrl,
            webhookByEvents: false,
            webhookBase64: true,
            events: [
              "MESSAGES_UPSERT",
              "MESSAGES_UPDATE",
              "CONNECTION_UPDATE",
            ],
          },
        }),
      }
    );
    if (!res.ok) {
      throw new Error(
        res.json?.message || `Failed to set Evolution webhook (HTTP ${res.status})`
      );
    }
    return { ok: true, message: "Evolution webhook registered successfully!" };
  },

  async logoutInstance(cfg: EvolutionConfig) {
    const res = await this.request(
      cfg,
      `/instance/logout/${encodeURIComponent(cfg.instance)}`,
      { method: "DELETE" }
    );
    return { ok: res.ok, message: res.ok ? "Disconnected WhatsApp session." : "Logout failed." };
  },

  async sendText(cfg: EvolutionConfig, toDigits: string, text: string) {
    const res = await this.request(
      cfg,
      `/message/sendText/${encodeURIComponent(cfg.instance)}`,
      {
        method: "POST",
        body: JSON.stringify({
          number: toDigits,
          text,
        }),
      }
    );
    if (!res.ok) {
      throw new Error(
        res.json?.response?.message?.[0] ||
          res.json?.message ||
          `Evolution sendText HTTP ${res.status}`
      );
    }
    return { id: res.json?.key?.id || res.json?.id || null, raw: res.json };
  },

  async sendLocation(
    cfg: EvolutionConfig,
    toDigits: string,
    params: {
      latitude: number;
      longitude: number;
      name?: string;
      address?: string;
    }
  ) {
    const res = await this.request(
      cfg,
      `/message/sendLocation/${encodeURIComponent(cfg.instance)}`,
      {
        method: "POST",
        body: JSON.stringify({
          number: toDigits,
          latitude: params.latitude,
          longitude: params.longitude,
          name: params.name || "Location",
          address: params.address || "",
        }),
      }
    );
    if (!res.ok) {
      throw new Error(
        res.json?.response?.message?.[0] ||
          res.json?.message ||
          `Evolution sendLocation HTTP ${res.status}`
      );
    }
    return { id: res.json?.key?.id || res.json?.id || null, raw: res.json };
  },

  async sendMedia(
    cfg: EvolutionConfig,
    toDigits: string,
    params: {
      mediatype: "image" | "video" | "document" | "audio";
      mediaBase64OrUrl: string;
      mimetype?: string;
      caption?: string;
      fileName?: string;
    }
  ) {
    if (params.mediatype === "audio") {
      const res = await this.request(
        cfg,
        `/message/sendWhatsAppAudio/${encodeURIComponent(cfg.instance)}`,
        {
          method: "POST",
          body: JSON.stringify({
            number: toDigits,
            audio: params.mediaBase64OrUrl,
          }),
        }
      );
      if (!res.ok) {
        throw new Error(res.json?.message || `Evolution sendAudio HTTP ${res.status}`);
      }
      return { id: res.json?.key?.id || res.json?.id || null, raw: res.json };
    }

    const res = await this.request(
      cfg,
      `/message/sendMedia/${encodeURIComponent(cfg.instance)}`,
      {
        method: "POST",
        body: JSON.stringify({
          number: toDigits,
          mediatype: params.mediatype,
          mimetype: params.mimetype || "application/octet-stream",
          caption: params.caption || "",
          media: params.mediaBase64OrUrl,
          fileName: params.fileName || "attachment",
        }),
      }
    );
    if (!res.ok) {
      throw new Error(
        res.json?.response?.message?.[0] ||
          res.json?.message ||
          `Evolution sendMedia HTTP ${res.status}`
      );
    }
    return { id: res.json?.key?.id || res.json?.id || null, raw: res.json };
  },

  async fetchChatsAndMessages(cfg: EvolutionConfig) {
    const chatsRes = await this.request(
      cfg,
      `/chat/findChats/${encodeURIComponent(cfg.instance)}`,
      { method: "POST", body: JSON.stringify({}) }
    );
    const chats: any[] = Array.isArray(chatsRes.json) ? chatsRes.json : [];
    return chats.slice(0, 30);
  },

  async fetchMessagesForJid(cfg: EvolutionConfig, remoteJid: string, limit = 30) {
    const msgRes = await this.request(
      cfg,
      `/chat/findMessages/${encodeURIComponent(cfg.instance)}`,
      {
        method: "POST",
        body: JSON.stringify({
          where: { key: { remoteJid } },
          limit,
        }),
      }
    );
    const records = msgRes.json?.messages?.records || msgRes.json?.records || msgRes.json;
    return Array.isArray(records) ? records : [];
  },

  async getMediaBase64(cfg: EvolutionConfig, messageId: string, remoteJid?: string) {
    const res = await this.request(
      cfg,
      `/chat/getBase64FromMediaMessage/${encodeURIComponent(cfg.instance)}`,
      {
        method: "POST",
        body: JSON.stringify({
          message: { key: { id: messageId, ...(remoteJid ? { remoteJid } : {}) } },
          convertToMp4: false,
        }),
      }
    );
    if (!res.ok || !res.json?.base64) return null;
    return {
      base64: String(res.json.base64),
      mimetype: String(res.json.mimetype || "application/octet-stream"),
    };
  },
};
