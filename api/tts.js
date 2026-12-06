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
  if (!apiKeys.length) {
    return res.status(503).json({ error: "Vercel मा GEMINI_API_KEY configure गरिएको छैन।" });
  }

  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const language = typeof body?.language === "string" ? body.language : "ne";
    const style = typeof body?.style === "string" ? body.style : "bulletin";
    const languages = ["ne", "hi", "en"];
    const styles = ["bulletin", "breaking", "headline", "detailed", "documentary"];
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr"];
    const voiceName = typeof body?.voiceName === "string" && voices.includes(body.voiceName) ? body.voiceName : "Charon";

    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने text लेख्नुहोस्।" });
    if (text.length > 8000) return res.status(413).json({ error: "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।" });
    if (!languages.includes(language)) return res.status(400).json({ error: "नेपाली, हिन्दी वा English भाषा छान्नुहोस्।" });
    if (!styles.includes(style)) return res.status(400).json({ error: "समाचारको शैली छान्नुहोस्।" });

    const styleGuide = {
      bulletin: "Professional television news bulletin, clear diction, medium pace.",
      breaking: "Urgent breaking-news delivery, energetic and serious, never sensational.",
      headline: "Crisp headline delivery with short, clear pauses between headlines.",
      detailed: "Measured detailed news-report delivery with clear emphasis on facts.",
      documentary: "Warm, steady, authoritative documentary-news narration."
    }[style];

    const makeWav = pcm => {
      const sampleRate = 24000, channels = 1, bitsPerSample = 16;
      const byteRate = sampleRate * channels * bitsPerSample / 8;
      const wav = Buffer.alloc(44 + pcm.length);
      wav.write("RIFF", 0);
      wav.writeUInt32LE(36 + pcm.length, 4);
      wav.write("WAVE", 8);
      wav.write("fmt ", 12);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(channels, 22);
      wav.writeUInt32LE(sampleRate, 24);
      wav.writeUInt32LE(byteRate, 28);
      wav.writeUInt16LE(channels * bitsPerSample / 8, 32);
      wav.writeUInt16LE(bitsPerSample, 34);
      wav.write("data", 36);
      wav.writeUInt32LE(pcm.length, 40);
      pcm.copy(wav, 44);
      return wav;
    };

    const sendWav = audio => {
      if (!audio || audio.length <= 44) return res.status(502).json({ error: "AI ले उपयोगी audio फर्काएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।" });
      const wav = audio.toString("ascii", 0, 4) === "RIFF" ? audio : makeWav(audio);
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wav.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
      return res.status(200).send(wav);
    };

    let lastStatus = 502;
    let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";

    // Use the supported Gemini Developer API GenerateContent endpoint.
    // Gemini 3.8 TTS returns a complete WAV; the older 2.5 preview may return raw PCM.
    const models = [
      { name: "gemini-3.8-flash-lite-tts", version: "3.8" },
      { name: "gemini-3.8-flash-tts", version: "3.8" },
      { name: "gemini-2.5-flash-preview-tts", version: "2.5" }
    ];
    let saw429 = false;
    let saw403 = false;
    const modelFailures = [];

    for (const apiKey of apiKeys) {
      for (const model of models) {
        let response;
        let data = {};
        const speechConfig = model.version === "3.8"
          ? { voiceConfig: { voice: voiceName } }
          : { voiceConfig: { prebuiltVoiceConfig: { voiceName } } };

        try {
          response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/" + model.name + ":generateContent",
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
              body: JSON.stringify({
                contents: [{
                  role: "user",
                  parts: [{
                    text,
                    ...(model.version === "3.8" ? { speechMetadata: { style: styleGuide } } : {})
                  }]
                }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig
                }
              }),
              signal: AbortSignal.timeout(50000)
            }
          );
          data = await response.json().catch(() => ({}));
        } catch (error) {
          lastStatus = error?.name === "TimeoutError" ? 504 : 502;
          lastMessage = error?.name === "TimeoutError"
            ? "Audio बनाउन धेरै समय लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"
            : "Gemini सेवासँग जडान हुन सकेन।";
          continue;
        }

        if (!response.ok) {
          const status = response.status;
          const message = data?.error?.message || "Gemini TTS request असफल भयो।";
          modelFailures.push({ model: model.name, status, message });
          if (status === 429) saw429 = true;
          if (status === 401 || status === 403) saw403 = true;
          lastStatus = status;
          lastMessage = message;
          // Try the next compatible model; preserve quota/auth failures for the final response.
          continue;
        }

        const parts = data?.candidates?.[0]?.content?.parts || [];
        const audioPart = parts.find(part =>
          part?.inlineData?.data || part?.inline_data?.data
        );
        const encoded = audioPart?.inlineData?.data || audioPart?.inline_data?.data;
        if (encoded) {
          const audio = Buffer.from(encoded, "base64");
          if (audio.length > 44) return sendWav(audio);
        }
        lastStatus = 502;
        lastMessage = "Gemini ले खाली audio फर्कायो।";
        modelFailures.push({ model: model.name, status: 502, message: lastMessage });
      }
      if (saw403) {
        return res.status(403).json({
          error: "Gemini API ले यस project लाई TTS model access दिएन। Google AI Studio मा यही API key को project, account verification र model access जाँच गर्नुहोस्।",
          models: modelFailures.map(({ model, status }) => ({ model, status }))
        });
      }
    }

    if (saw429 || lastStatus === 429) {
      return res.status(429).json({
        error: "Gemini API quota वा rate limit पुगेको छ। उपलब्ध Gemini TTS model हरू प्रयास गरिए, तर Google ले request स्वीकार गरेन। Google AI Studio को Rate limits मा यही project को TTS quota जाँच गर्नुहोस्।",
        models: modelFailures.map(({ model, status }) => ({ model, status }))
      });
    }
    return res.status(lastStatus).json({ error: lastMessage });
  } catch (error) {
    console.error("Gemini TTS error:", error?.name || "UnknownError");
    return res.status(500).json({ error: "Audio बनाउन सकिएन। Gemini API key, model access र quota जाँच गर्नुहोस्।" });
  }
}
