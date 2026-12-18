export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export interface GeminiGenerateOptions {
  apiKey: string;
  model?: string | null;
  systemPrompt?: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
}

export type GeminiJsonOptions = Omit<GeminiGenerateOptions, "responseMimeType">;

/**
 * Calls the Gemini generateContent endpoint and returns the raw text of the first candidate.
 */
export async function callGeminiGenerate(options: GeminiGenerateOptions): Promise<string> {
  const {
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    temperature,
    maxOutputTokens,
    responseMimeType,
  } = options;

  const resolvedModel = (model || "gemini-2.5-flash").trim();
  const generationConfig: Record<string, unknown> = {};
  if (temperature !== undefined) generationConfig.temperature = temperature;
  if (maxOutputTokens !== undefined) generationConfig.maxOutputTokens = maxOutputTokens;
  if (responseMimeType) generationConfig.responseMimeType = responseMimeType;

  const body: Record<string, unknown> = {
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }
  if (Object.keys(generationConfig).length > 0) {
    body.generationConfig = generationConfig;
  }

  const res = await fetch(
    `${GEMINI_API_BASE}/${encodeURIComponent(resolvedModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Gemini API error (HTTP ${res.status})`);
  }

  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty response.");
  }
  return String(rawText);
}

/**
 * Calls Gemini with JSON response mode and parses the returned JSON (stripping markdown fences if present).
 */
export async function callGeminiJson<T = any>(options: GeminiJsonOptions): Promise<T> {
  const rawText = await callGeminiGenerate({
    ...options,
    temperature: options.temperature ?? 0.25,
    responseMimeType: "application/json",
  });

  try {
    return JSON.parse(rawText) as T;
  } catch {
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    return JSON.parse(cleaned) as T;
  }
}
