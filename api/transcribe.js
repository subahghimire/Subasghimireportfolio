export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigins = [
    "https://subas-ghimire.vercel.app",
    "https://subas-ghimire.com.np",
    "https://www.subas-ghimire.com.np"
  ];
  if (allowedOrigins.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const apiKeys = [...new Set([
    process.env.GEMINI_API_KEY,
    process.env.SUBAS_ASSISTANCE,
    process.env.GEMINI_API_KEY_BACKUP
  ].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean))];
  if (!apiKeys.length) return res.status(503).json({ error: "Gemini API key is not configured on this website." });

  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const audioBase64 = body?.audioBase64;
    const mimeType = body?.mimeType;
    if (typeof audioBase64 !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(audioBase64)) {
      return res.status(400).json({ error: "A valid audio recording is required." });
    }
    if (audioBase64.length > 3200000) {
      return res.status(413).json({ error: "Audio is too large. Use a shorter video (up to about 10 minutes) or import an SRT/VTT subtitle file." });
    }
    const allowedMime = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac"];
    if (!allowedMime.includes(mimeType)) return res.status(400).json({ error: "Unsupported audio format. Please use a recent Chrome browser." });

    const prompt = "Transcribe every spoken word in this audio in its original spoken language. Automatically identify the language. Do not translate, summarize, paraphrase, add headings, or invent missing words. Preserve the original wording and script. Use punctuation and paragraph breaks for readability. If a short section is genuinely unintelligible, write [अस्पष्ट] or [unclear] in the same language context. Return only the transcript.";

    let lastStatus = 502;
    let lastMessage = "Could not transcribe this audio.";
    for (let index = 0; index < apiKeys.length; index++) {
      let response;
      try {
        response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKeys[index] },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [
              { text: prompt },
              { inlineData: { mimeType, data: audioBase64 } }
            ] }],
            generationConfig: { temperature: 0, maxOutputTokens: 8192 }
          }),
          signal: AbortSignal.timeout(55000)
        });
      } catch (error) {
        lastStatus = error?.name === "TimeoutError" ? 504 : 502;
        lastMessage = error?.name === "TimeoutError" ? "Transcription timed out. Try a shorter video." : "Could not connect to the AI transcription service.";
        continue;
      }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        lastStatus = response.status;
        lastMessage = data?.error?.message || "Gemini transcription request failed.";
        if ([400, 413].includes(response.status)) return res.status(lastStatus).json({ error: lastMessage });
        continue;
      }
      const transcript = (data?.candidates?.[0]?.content?.parts || [])
        .filter(part => typeof part.text === "string")
        .map(part => part.text)
        .join("\n")
        .trim();
      if (!transcript) return res.status(502).json({ error: "AI did not return transcript text. Try a different source file." });
      return res.status(200).json({ transcript, model: "gemini-2.5-flash" });
    }
    return res.status(lastStatus).json({ error: lastMessage });
  } catch (error) {
    console.error("Reel transcription error:", error?.name || "Error");
    return res.status(500).json({ error: "Transcription failed. Please try again." });
  }
}