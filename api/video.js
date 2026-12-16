const MODEL = "gemini-omni-1.2-flash";
const BASE = "https://generativelanguage.googleapis.com/v1beta/interactions";
const ALLOWED_ORIGINS = new Set([
  "https://subas-ghimire.vercel.app",
  "https://subas-ghimire.com.np",
  "https://www.subas-ghimire.com.np"
]);

function fail(res, status, error, code) {
  return res.status(status).json({ error, code });
}
function parseBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch {}
  }
  return {};
}
function getVideoContent(interaction) {
  const root = interaction?.interaction || interaction;
  const direct = root?.output_video || root?.outputVideo;
  if (direct?.type === "video" && typeof direct.data === "string" && direct.data) return direct;
  if (typeof direct?.data === "string" && direct.data) return { ...direct, type: "video" };
  for (const step of root?.steps || interaction?.steps || []) {
    if (step?.type !== "model_output") continue;
    for (const item of step?.content || []) {
      if (item?.type === "video" && typeof item.data === "string" && item.data) return item;
    }
  }
  return null;
}
async function googleRequest(url, options, keys) {
  let lastResponse;
  for (let i = 0; i < keys.length; i++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: { ...(options.headers || {}), "x-goog-api-key": keys[i] },
        signal: AbortSignal.timeout(50000)
      });
      if (![401, 403, 429, 500, 502, 503, 504].includes(response.status) || i === keys.length - 1) return response;
      lastResponse = response;
    } catch (error) {
      if (i === keys.length - 1) throw error;
    }
  }
  return lastResponse;
}

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  let allowed = ALLOWED_ORIGINS.has(origin);
  try {
    const host = new URL(origin).hostname;
    if (host.endsWith(".vercel.app") && host.startsWith("subas-ghimire-")) allowed = true;
  } catch {}
  if (origin && !allowed) return fail(res, 403, "यो वेबसाइटबाट अनुरोध गर्न अनुमति छैन।", "ORIGIN_NOT_ALLOWED");
  if (allowed) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!["GET", "POST"].includes(req.method)) return fail(res, 405, "Method not allowed", "METHOD_NOT_ALLOWED");

  const keys = [...new Set([
    process.env.GEMINI_API_KEY,
    process.env.SUBAS_ASSISTANCE,
    process.env.GEMINI_API_KEY_BACKUP
  ].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean))];
  if (!keys.length) return fail(res, 503, "Vercel Environment Variables मा Gemini API key configure गरिएको छैन।", "VIDEO_API_KEY_MISSING");

  try {
    if (req.method === "POST") {
      const body = parseBody(req);
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";
      const resolution = ["360p", "720p", "1080p", "4k"].includes(body.resolution) ? body.resolution : "720p";
      if (!prompt) return fail(res, 400, "Video prompt आवश्यक छ।", "VIDEO_PROMPT_REQUIRED");
      if (prompt.length > 10000) return fail(res, 413, "Video prompt धेरै लामो छ।", "VIDEO_PROMPT_TOO_LONG");

      // Veo 3.1 Gemini Developer API endpoints were retired. Gemini Omni 1.2
      // Flash is the supported replacement and uses the Interactions API.
      const response = await googleRequest(BASE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          input: [{ type: "text", text: prompt }],
          generation_config: { video_config: { task: "text_to_video" } },
          response_format: {
            type: "video",
            delivery: "inline",
            aspect_ratio: aspectRatio,
            duration: "8s",
            resolution
          },
          background: true,
          store: true
        })
      }, keys);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = data?.error?.message || data?.message || "AI video request सुरु हुन सकेन।";
        const code = response.status === 429 ? "VIDEO_QUOTA_OR_RATE_LIMIT"
          : [401, 403].includes(response.status) ? "VIDEO_AUTH_OR_PERMISSION"
          : response.status === 404 ? "VIDEO_MODEL_UNAVAILABLE"
          : response.status >= 500 ? "VIDEO_UPSTREAM_ERROR" : "VIDEO_REQUEST_FAILED";
        console.error("[video] Generation rejected", { status: response.status, code, message: String(message).slice(0, 350), model: MODEL });
        return fail(res, response.status, message, code);
      }
      const id = data?.id || data?.interaction?.id;
      if (!id) return fail(res, 502, "Gemini ले video interaction ID फर्काएन।", "VIDEO_INTERACTION_MISSING");
      return res.status(200).json({ operation: id, model: MODEL, message: "Video generation started." });
    }

    const operation = typeof req.query?.operation === "string" ? req.query.operation : "";
    if (!/^[-A-Za-z0-9_.:]+$/.test(operation)) return fail(res, 400, "Invalid interaction ID", "VIDEO_INTERACTION_INVALID");
    const download = req.query?.download === "1";
    const response = await googleRequest(BASE + "/" + encodeURIComponent(operation), { method: "GET" }, keys);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data?.error?.message || data?.message || "Video status जाँच गर्न सकिएन।";
      return fail(res, response.status, message, "VIDEO_STATUS_FAILED");
    }
    const status = data?.interaction?.status || data?.status || "";
    if (status === "failed") {
      const message = data?.errors?.[0]?.message || data?.error?.message || "AI video generation असफल भयो। Prompt परिवर्तन गरेर फेरि प्रयास गर्नुहोस्।";
      return res.status(200).json({ done: true, error: message, code: "VIDEO_GENERATION_FAILED" });
    }
    if (status !== "completed") return res.status(200).json({ done: false, status: status || "in_progress" });
    if (!download) return res.status(200).json({ done: true, ready: true });

    const video = getVideoContent(data);
    if (!video) {
      console.error("[video] Completed interaction missing inline video data", {
        interaction: operation, steps: (data?.steps || []).map(step => ({ type: step?.type, contentTypes: (step?.content || []).map(x => x?.type) }))
      });
      return fail(res, 502, "Video तयार भएको छ तर inline MP4 data भेटिएन। फेरि प्रयास गर्नुहोस्।", "VIDEO_OUTPUT_MISSING");
    }
    const buffer = Buffer.from(video.data, "base64");
    if (!buffer.length || buffer.length < 1024) return fail(res, 502, "Gemini ले अपूर्ण video फर्कायो।", "VIDEO_OUTPUT_INCOMPLETE");
    res.setHeader("Content-Type", video.mime_type || "video/mp4");
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("Content-Disposition", 'attachment; filename="subas-ai-video.mp4"');
    return res.status(200).send(buffer);
  } catch (error) {
    const timeout = error?.name === "TimeoutError";
    console.error("[video] API failure", { errorName: error?.name || "Error", message: String(error?.message || "").slice(0, 300) });
    return fail(res, timeout ? 504 : 502, timeout ? "Gemini video service timed out. फेरि प्रयास गर्नुहोस्।" : "Gemini video service सँग जडान हुन सकेन।", timeout ? "VIDEO_TIMEOUT" : "VIDEO_NETWORK_FAILURE");
  }
}
