export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigins = [
    "https://subas-ghimire.vercel.app",
    "https://subas-ghimire.com.np",
    "https://www.subas-ghimire.com.np"
  ];
  let allowedOrigin = allowedOrigins.includes(origin);
  try {
    const host = new URL(origin).hostname;
    if (host.endsWith(".vercel.app") && host.startsWith("subas-ghimire-")) allowedOrigin = true;
  } catch {}
  if (allowedOrigin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const requestId = `free-tts-${Date.now().toString(36)}`;
  res.setHeader("X-Request-Id", requestId);
  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const language = typeof body?.language === "string" ? body.language : "ne";
    const languageCode = { ne: "ne", hi: "hi", en: "en" }[language];
    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने text लेख्नुहोस्।", code: "EMPTY_TEXT" });
    if (!languageCode) return res.status(400).json({ error: "नेपाली, हिन्दी वा English छान्नुहोस्।", code: "UNSUPPORTED_LANGUAGE" });
    if (Array.from(text).length > 2500) {
      return res.status(413).json({ error: "Free backup मा २,५०० characters सम्मको script मात्र चल्छ। छोटो भाग बनाएर Generate गर्नुहोस्।", code: "FREE_TTS_TEXT_TOO_LONG" });
    }

    // Google Translate's web TTS RPC is an undocumented, no-key fallback.
    // Keep chunks at the upstream 100-character limit and preserve order.
    const chars = Array.from(text);
    const chunks = [];
    while (chars.length) {
      let end = Math.min(100, chars.length);
      if (end < chars.length) {
        const candidate = chars.slice(0, end).join("");
        const boundary = Math.max(candidate.lastIndexOf("।"), candidate.lastIndexOf("."), candidate.lastIndexOf("!"), candidate.lastIndexOf("?"), candidate.lastIndexOf(" "), candidate.lastIndexOf("\n"));
        if (boundary > 35) end = boundary + 1;
      }
      chunks.push(chars.splice(0, end).join("").trim());
    }
    const audioParts = [];
    for (let index = 0; index < chunks.length; index++) {
      const rpcParam = JSON.stringify([chunks[index], languageCode, null, "null"]);
      const rpc = JSON.stringify([[["jQ1olc", rpcParam, null, "generic"]]]);
      const response = await fetch("https://translate.google.com/_/TranslateWebserverUi/data/batchexecute", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=utf-8",
          "Referer": "https://translate.google.com/",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"
        },
        body: "f.req=" + encodeURIComponent(rpc) + "&",
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) {
        console.error("[free-tts] upstream rejected chunk", { requestId, status: response.status, chunk: index + 1 });
        return res.status(502).json({ error: "Free TTS सेवा अहिले उपलब्ध छैन। केहीबेरपछि फेरि प्रयास गर्नुहोस्।", code: "FREE_TTS_UPSTREAM_ERROR", requestId });
      }
      const responseText = await response.text();
      const line = responseText.split("\n").find(item => item.includes("jQ1olc"));
      const match = line && line.match(/"jQ1olc","((?:\\.|[^"])*)"/);
      const encodedAudio = match ? JSON.parse(JSON.parse("\\"" + match[1] + "\\""))?.[0] : "";
      if (!encodedAudio) {
        console.error("[free-tts] no audio in upstream response", { requestId, chunk: index + 1 });
        return res.status(502).json({ error: "Free TTS ले audio फर्काएन। केहीबेरपछि फेरि प्रयास गर्नुहोस्।", code: "FREE_TTS_NO_AUDIO", requestId });
      }
      audioParts.push(Buffer.from(encodedAudio, "base64"));
    }

    const mp3 = Buffer.concat(audioParts);
    if (mp3.length < 256) {
      return res.status(502).json({ error: "Free TTS बाट अपूर्ण audio आयो। फेरि प्रयास गर्नुहोस्।", code: "FREE_TTS_INCOMPLETE", requestId });
    }
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(mp3.length));
    res.setHeader("Content-Disposition", 'attachment; filename="subas-free-voice.mp3"');
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-TTS-Provider", "google-translate-free");
    return res.status(200).send(mp3);
  } catch (error) {
    console.error("[free-tts] failed", { requestId, name: error?.name || "Error", message: String(error?.message || "").slice(0, 300) });
    return res.status(error?.name === "TimeoutError" ? 504 : 502).json({
      error: error?.name === "TimeoutError" ? "Free TTS ले समय लियो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।" : "Free TTS सेवा अहिले चल्न सकेन।",
      code: error?.name === "TimeoutError" ? "FREE_TTS_TIMEOUT" : "FREE_TTS_FAILED",
      requestId
    });
  }
}
