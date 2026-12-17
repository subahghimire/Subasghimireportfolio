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
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const apiKeys = [...new Set([
    process.env.GEMINI_API_KEY,
    process.env.SUBAS_ASSISTANCE
  ].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean))];
  if (!apiKeys.length) return res.status(503).json({ error: "Vercel मा GEMINI_API_KEY configure गरिएको छैन।" });

  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const language = typeof body?.language === "string" ? body.language : "ne";
    const style = typeof body?.style === "string" ? body.style : "bulletin";
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr"];
    const voiceName = typeof body?.voiceName === "string" && voices.includes(body.voiceName) ? body.voiceName : "Charon";
    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने text लेख्नुहोस्।" });
    if (text.length > 8000) return res.status(413).json({ error: "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।" });
    if (!["ne", "hi", "en"].includes(language)) return res.status(400).json({ error: "नेपाली, हिन्दी वा English भाषा छान्नुहोस्।" });

    const styleGuide = ({
      bulletin: "Professional television news bulletin, clear diction, medium pace.",
      breaking: "Urgent breaking-news delivery, energetic and serious, never sensational.",
      headline: "Crisp headline delivery with short, clear pauses between headlines.",
      detailed: "Measured detailed news-report delivery with clear emphasis on facts.",
      documentary: "Warm, steady, authoritative documentary-news narration."
    })[style] || "Professional television news narration, clear diction, medium pace.";

    const makeWav = pcm => {
      const sampleRate = 24000, channels = 1, bitsPerSample = 16;
      const byteRate = sampleRate * channels * bitsPerSample / 8;
      const wav = Buffer.alloc(44 + pcm.length);
      wav.write("RIFF", 0); wav.writeUInt32LE(36 + pcm.length, 4);
      wav.write("WAVE", 8); wav.write("fmt ", 12); wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20); wav.writeUInt16LE(channels, 22);
      wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(byteRate, 28);
      wav.writeUInt16LE(2, 32); wav.writeUInt16LE(bitsPerSample, 34);
      wav.write("data", 36); wav.writeUInt32LE(pcm.length, 40);
      return wav;
    };
    const sendWav = audio => {
      if (!audio || audio.length <= 44) throw new Error("Gemini ले उपयोगी audio फर्काएन।");
      const wav = audio.toString("ascii", 0, 4) === "RIFF" ? audio : makeWav(audio);
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wav.length));
      res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
      return res.status(200).send(wav);
    };

    let saw429 = false, saw403 = false, lastStatus = 502;
    const failures = [];
    for (const apiKey of apiKeys) {
      // Gemini 3.8 TTS uses the Interactions API (not generateContent).
      for (const model of ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"]) {
        let response, data = {};
        try {
          response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              model,
              input: [{
                type: "user_input",
                content: [{
                  type: "text",
                  text,
                  annotations: [{ type: "speech_metadata", style: styleGuide }]
                }]
              }],
              response_format: { type: "audio" },
              generation_config: { speech_config: [{ voice: voiceName, language: ({ ne: "ne", hi: "hi", en: "en" })[language] }] }
            }),
            signal: AbortSignal.timeout(50000)
          });
          data = await response.json().catch(() => ({}));
        } catch (error) {
          lastStatus = error?.name === "TimeoutError" ? 504 : 502;
          failures.push({ model, status: lastStatus, message: error?.message || "Network error" });
          continue;
        }
        if (!response.ok) {
          lastStatus = response.status;
          if (lastStatus === 429) saw429 = true;
          if (lastStatus === 401 || lastStatus === 403) saw403 = true;
          failures.push({ model, status: lastStatus, message: data?.error?.message || "Request failed" });
          continue;
        }
        const outputAudio = data?.output_audio?.data;
        const stepAudio = (data?.steps || [])
          .flatMap(step => step?.content || [])
          .filter(item => item?.type === "audio" && item?.data)
          .map(item => item.data).pop();
        const encoded = outputAudio || stepAudio;
        if (encoded) return sendWav(Buffer.from(encoded, "base64"));
        failures.push({ model, status: 502, message: "No audio data in Interactions response" });
        lastStatus = 502;
      }
      if (saw403) break;
    }

    // Compatibility fallback for the Gemini 2.5 preview TTS GenerateContent API.
    if (!saw403) {
      for (const apiKey of apiKeys) {
        const model = "gemini-2.5-flash-preview-tts";
        try {
          const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              contents: [{ parts: [{ text }] }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
              }
            }),
            signal: AbortSignal.timeout(50000)
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) {
            lastStatus = response.status;
            if (lastStatus === 429) saw429 = true;
            if (lastStatus === 401 || lastStatus === 403) saw403 = true;
            failures.push({ model, status: lastStatus, message: data?.error?.message || "Request failed" });
            continue;
          }
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const encoded = parts.find(part => part?.inlineData?.data || part?.inline_data?.data);
          const audioData = encoded?.inlineData?.data || encoded?.inline_data?.data;
          if (audioData) return sendWav(Buffer.from(audioData, "base64"));
          lastStatus = 502;
          failures.push({ model, status: 502, message: "No audio data in GenerateContent response" });
        } catch (error) {
          lastStatus = error?.name === "TimeoutError" ? 504 : 502;
          failures.push({ model, status: lastStatus, message: error?.message || "Network error" });
        }
      }
    }

    if (saw403) return res.status(403).json({
      error: "Gemini API ले यस project लाई TTS access दिएन। Google AI Studio मा यही API key को project र model access जाँच गर्नुहोस्।",
      models: failures.map(({ model, status }) => ({ model, status }))
    });
    if (saw429) return res.status(429).json({
      error: "Gemini को free-tier quota वा rate limit अहिले पुगेको छ। केही समयपछि फेरि प्रयास गर्नुहोस् वा AI Studio मा यस project को TTS Rate limits जाँच गर्नुहोस्।",
      models: failures.map(({ model, status }) => ({ model, status }))
    });
    console.error("Gemini TTS models failed:", failures);
    return res.status(lastStatus).json({
      error: lastStatus === 404
        ? "Gemini TTS model/API उपलब्ध भएन। Model access वा API version जाँच गर्नुहोस्।"
        : "Gemini बाट audio आउन सकेन। फेरि प्रयास गर्नुहोस्।",
      models: failures.map(({ model, status }) => ({ model, status }))
    });
  } catch (error) {
    console.error("Gemini TTS handler error:", error?.name || "UnknownError");
    return res.status(500).json({ error: "Audio बनाउन सकिएन। API configuration जाँच गर्नुहोस्।" });
  }
}
