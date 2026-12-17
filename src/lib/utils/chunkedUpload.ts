export interface ChunkedImportOptions {
  sourceName: string;
  campaignId?: string;
  skipDuplicates: boolean;
  duplicateMode?: "skip" | "merge" | "allow";
  defaultStatus?: string;
  fieldMapping?: Record<string, string>;
}

function postChunkWithProgress(
  url: string,
  headers: Record<string, string>,
  body: Blob,
  onChunkProgress: (loadedBytes: number) => void
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onChunkProgress(ev.loaded);
      }
    };
    xhr.onload = () => {
      resolve({ status: xhr.status, text: xhr.responseText || "" });
    };
    xhr.onerror = () => reject(new Error("Network error while uploading CSV chunk"));
    xhr.ontimeout = () => reject(new Error("Upload timed out while sending CSV chunk"));
    xhr.send(body);
  });
}

export async function uploadCsvInChunks(
  file: File,
  options: ChunkedImportOptions,
  onProgress?: (pct: number) => void
): Promise<any> {
  // Compress CSV with browser-native Gzip when available (shrinks CSVs ~5x-8x over slow uplinks)
  let payloadBlob: Blob = file;
  let encoding: "gzip" | "raw" = "raw";
  if (typeof CompressionStream !== "undefined") {
    try {
      const compressedStream = file.stream().pipeThrough(new CompressionStream("gzip"));
      const gzBlob = await new Response(compressedStream).blob();
      if (gzBlob.size > 0 && gzBlob.size < file.size) {
        payloadBlob = gzBlob;
        encoding = "gzip";
      }
    } catch {
      payloadBlob = file;
      encoding = "raw";
    }
  }

  const CHUNK_BYTES = 512 * 1024; // 512KB chunks — safely under 1MB Nginx/proxy defaults with frequent progress
  const totalBytes = Math.max(1, payloadBlob.size);
  const totalChunks = Math.max(1, Math.ceil(payloadBlob.size / CHUNK_BYTES));
  const uploadId = `u_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  let finalData: any = null;

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_BYTES;
    const end = Math.min(payloadBlob.size, start + CHUNK_BYTES);
    const slice = payloadBlob.slice(start, end);
    const isLast = i === totalChunks - 1;

    const headers: Record<string, string> = {
      "Content-Type": "application/octet-stream",
      "x-upload-id": uploadId,
      "x-chunk-index": String(i),
      "x-chunk-last": String(isLast),
      "x-upload-encoding": encoding,
    };

    if (isLast) {
      headers["x-source-name"] = encodeURIComponent(options.sourceName || file.name);
      headers["x-campaign-id"] = options.campaignId || "none";
      headers["x-skip-duplicates"] = String(options.skipDuplicates);
      if (options.duplicateMode) {
        headers["x-duplicate-mode"] = options.duplicateMode;
      }
      headers["x-default-status"] = encodeURIComponent(options.defaultStatus || "New");
      if (options.fieldMapping) {
        headers["x-field-mapping"] = encodeURIComponent(JSON.stringify(options.fieldMapping));
      }
    }

    const res = await postChunkWithProgress(
      "/api/leads/import/chunk",
      headers,
      slice,
      (loadedInChunk) => {
        const uploadedSoFar = Math.min(totalBytes, start + loadedInChunk);
        const pct = Math.min(99, Math.round((uploadedSoFar / totalBytes) * 100));
        onProgress?.(pct);
      }
    );

    let parsed: any;
    try {
      parsed = JSON.parse(res.text);
    } catch {
      throw new Error(`Server returned non-JSON response (${res.status}).`);
    }

    if (res.status < 200 || res.status >= 300) {
      throw new Error(parsed?.error || `Chunk ${i + 1}/${totalChunks} failed (${res.status})`);
    }

    onProgress?.(Math.round((end / totalBytes) * 100));
    if (isLast) {
      finalData = parsed;
    }
  }

  return finalData;
}
