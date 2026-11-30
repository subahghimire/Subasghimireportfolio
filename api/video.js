export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigins = [
    "https://subas-ghimire.vercel.app",
    "https://subas-ghimire.com.np",
    "https://www.subas-ghimire.com.np"
  ];
  if (allowedOrigins.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!["GET", "POST"].includes(req.method)) return res.status(405).json({ error: "Method not allowed" });

  const apiKeys = [...new Set([
    process.env.GEMINI_API_KEY,
    process.env.SUBAS_ASSISTANCE,
    process.env.GEMINI_API_KEY_BACKUP
  ].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean))];
  if (!apiKeys.length) return res.status(503).json({ error: "Gemini API key is not configured" });

  const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

  // Try another configured key only for key/permission/quota errors.
  async function requestWithKeys(url, options = {}) {
    let response;
    for (let index = 0; index < apiKeys.length; index++) {
      response = await fetch(url, {
        ...options,
        headers: { ...(options.headers || {}), "x-goog-api-key": apiKeys[index] },
        signal: AbortSignal.timeout(45000)
      });
      if (![401, 403, 429].includes(response.status) || index === apiKeys.length - 1) return response;
    }
    return response;
  }

  try {
    if (req.method === "POST") {
      let body = req.body;
      if (typeof body === "string") {
        try { body = JSON.parse(body); } catch { body = {}; }
      }
      const { prompt, model = "veo-3.1-fast-generate-preview", aspectRatio = "16:9", resolution = "720p" } = body || {};
      if (typeof prompt !== "string" || !prompt.trim()) return res.status(400).json({ error: "Video prompt is required" });

      const allowedModels = [
        "veo-3.1-generate-preview",
        "veo-3.1-fast-generate-preview",
        "veo-3.1-lite-generate-preview"
      ];
      if (!allowedModels.includes(model)) return res.status(400).json({ error: "Invalid video model" });

      const response = await requestWithKeys(`${BASE_URL}/models/${model}:predictLongRunning`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instances: [{ prompt: prompt.trim().slice(0, 10000) }],
          parameters: {
            aspectRatio: aspectRatio === "9:16" ? "9:16" : "16:9",
            resolution: resolution === "1080p" ? "1080p" : "720p",
            numberOfVideos: 1
          }
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return res.status(response.status).json({ error: data?.error?.message || "Video generation request failed" });
      return res.status(200).json({ operation: data?.name || null, model, message: "Video generation started." });
    }

    const operation = req.query?.operation;
    const download = req.query?.download === "1";
    if (typeof operation !== "string" || !operation) return res.status(400).json({ error: "Operation is required" });
    const validOperation = /^operations\/[A-Za-z0-9._-]+$/.test(operation) ||
      /^models\/[A-Za-z0-9._-]+:predictLongRunning\/operations\/[A-Za-z0-9._-]+$/.test(operation);
    if (!validOperation) return res.status(400).json({ error: "Invalid operation" });

    const statusResponse = await requestWithKeys(`${BASE_URL}/${operation}`, { method: "GET" });
    const data = await statusResponse.json().catch(() => ({}));
    if (!statusResponse.ok) return res.status(statusResponse.status).json({ error: data?.error?.message || "Could not check video status" });
    if (!data.done) return res.status(200).json({ done: false });
    if (data.error) return res.status(400).json({ done: true, error: data.error.message || "Video generation failed" });

    const videoUri = data?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
      data?.response?.generatedVideos?.[0]?.video?.uri;
    if (!videoUri) return res.status(500).json({ done: true, error: "Video completed but no video file was returned." });
    if (!download) return res.status(200).json({ done: true, ready: true });

    let parsedUri;
    try { parsedUri = new URL(videoUri); } catch { return res.status(502).json({ error: "Invalid video download URL" }); }
    if (parsedUri.protocol !== "https:" || parsedUri.hostname !== "generativelanguage.googleapis.com") {
      return res.status(502).json({ error: "Unexpected video download host" });
    }
    const videoResponse = await requestWithKeys(videoUri, { method: "GET" });
    if (!videoResponse.ok) {
      const errorText = await videoResponse.text();
      return res.status(videoResponse.status).json({ error: errorText || "Could not download generated video" });
    }
    const buffer = Buffer.from(await videoResponse.arrayBuffer());
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader("Content-Disposition", 'attachment; filename="subas-ai-video.mp4"');
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(buffer);
  } catch (error) {
    console.error("Veo video API error:", error?.name || "Error");
    const status = error?.name === "TimeoutError" ? 504 : 502;
    return res.status(status).json({ error: error?.name === "TimeoutError" ? "Video service timed out. Please try again." : "Video service error" });
  }
}
