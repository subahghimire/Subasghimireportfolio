export default async function handler(req, res) {
  if (req.method !== "GET" || req.query?.token !== "tts-smoke-7f3c91b8d42e6a0c5b1f9d83a76e204c") {
    return res.status(404).json({ error: "Not found" });
  }
  const keys = [...new Set([process.env.GEMINI_API_KEY, process.env.SUBAS_ASSISTANCE]
    .map(v => typeof v === "string" ? v.trim() : "").filter(Boolean))];
  if (!keys.length) return res.status(503).json({ ok: false, stage: "configuration", error: "No Gemini API key configured" });
  const payload = {
    contents: [{ role: "user", parts: [{ text: "नमस्कार, आजको समाचारमा स्वागत छ।", speechMetadata: { style: "clear, natural Nepali news presentation" } }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { voice: "Kore" } } }
  };
  let last = { status: 502, message: "No response" };
  for (const key of keys) {
    try {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(40000)
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        last = { status: r.status, message: data?.error?.message || "Gemini request failed" };
        continue;
      }
      const part = (data?.candidates?.[0]?.content?.parts || []).find(p => p?.inlineData?.data || p?.inline_data?.data);
      const encoded = part?.inlineData?.data || part?.inline_data?.data;
      if (!encoded) return res.status(502).json({ ok: false, stage: "response_parse", finishReason: data?.candidates?.[0]?.finishReason || null, promptFeedback: data?.promptFeedback || null });
      const bytes = Buffer.from(encoded, "base64");
      const isWav = bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WAVE";
      return res.status(200).json({ ok: true, model: "gemini-3.8-flash-lite-tts", audioBytes: bytes.length, wavHeader: isWav, mimeType: part?.inlineData?.mimeType || part?.inline_data?.mime_type || null });
    } catch (e) {
      last = { status: 502, message: e?.name === "TimeoutError" ? "Gemini request timed out" : "Gemini connection failed" };
    }
  }
  return res.status(last.status).json({ ok: false, stage: "gemini_api", error: last.message });
}