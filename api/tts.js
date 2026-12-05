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
    return res.status(503).json({ error: "Vercel मा GEMINI_API_KEY configure गरिएको छैन। Vercel → Settings → Environment Variables मा key राख्नुहोस्।" });
  }

  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr"];
    const voiceName = typeof body?.voiceName === "string" && voices.includes(body.voiceName) ? body.voiceName : "Charon";
    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने text लेख्नुहोस्।" });
    if (text.length > 8000) return res.status(413).json({ error: "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।" });

    const sendAudio = audioBytes => {
      if (!Buffer.isBuffer(audioBytes) || audioBytes.length < 100) {
        throw new Error("Gemini बाट आएको audio खाली वा अपूर्ण छ।");
      }
      // Gemini 2.5 Flash Preview TTS returns raw 24 kHz, mono, 16-bit PCM.
      // Wrap the PCM payload in a WAV container for browser playback/download.
      let wav = audioBytes;
      if (audioBytes.toString("ascii", 0, 4) !== "RIFF" ||
          audioBytes.toString("ascii", 8, 12) !== "WAVE") {
        const sampleRate = 24000, channels = 1, bitsPerSample = 16;
        const byteRate = sampleRate * channels * bitsPerSample / 8;
        wav = Buffer.alloc(44 + audioBytes.length);
        wav.write("RIFF", 0);
        wav.writeUInt32LE(36 + audioBytes.length, 4);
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
        wav.writeUInt32LE(audioBytes.length, 40);
        audioBytes.copy(wav, 44);
      }
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wav.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
      return res.status(200).send(wav);
    };

    let lastStatus = 502;
    let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
    // Use the documented Gemini TTS GenerateContent API. The transcript is
    // sent verbatim; no helper text or spoken preamble is added.
    const models = ["gemini-2.5-flash-preview-tts"];
    for (const apiKey of apiKeys) {
      for (const model of models) {
        let response;
        let data = {};
        try {
          response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey
              },
              body: JSON.stringify({
                contents: [{ role: "user", parts: [{ text }] }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName }
                    }
                  }
                }
              }),
              signal: AbortSignal.timeout(55000)
            }
          );
          data = await response.json().catch(() => ({}));
        } catch (error) {
          lastStatus = error?.name === "TimeoutError" ? 504 : 502;
          lastMessage = error?.name === "TimeoutError"
            ? "Audio बनाउन धेरै समय लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"
            : "Gemini सेवासँग जडान हुन सकेन।";
          console.error("Gemini TTS network error:", error?.name || "UnknownError");
          continue;
        }

        if (response.ok) {
          const audioPart = (data?.candidates || [])
            .flatMap(candidate => candidate?.content?.parts || [])
            .find(part => typeof part?.inlineData?.data === "string");
          if (audioPart?.inlineData?.data) {
            try {
              return sendAudio(Buffer.from(audioPart.inlineData.data, "base64"));
            } catch (error) {
              console.error("Gemini TTS audio payload error:", error?.message || "Invalid audio");
              lastStatus = 502;
              lastMessage = "Gemini बाट आएको audio file पढ्न मिलेन। फेरि प्रयास गर्नुहोस्।";
              continue;
            }
          }
          lastStatus = 502;
          lastMessage = "Gemini ले audio response पठाएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।";
          console.error("Gemini TTS response missing audio data");
          continue;
        }

        lastStatus = response.status;
        lastMessage = data?.error?.message || "Gemini TTS request असफल भयो।";
        console.error("Gemini TTS API error:", model, lastStatus, lastMessage.slice(0, 300));
        if (lastStatus === 429 || lastStatus === 401 || lastStatus === 403) break;
      }
      if ([401, 403, 429].includes(lastStatus)) {
        if (apiKeys.length > 1) continue;
        if (lastStatus === 429) {
          return res.status(429).json({ error: "Gemini API quota वा rate limit पुगेको छ। Google AI Studio मा API quota जाँच गर्नुहोस्।" });
        }
        return res.status(lastStatus).json({ error: "Gemini API key मान्य छैन वा यस project लाई TTS model access छैन। Vercel को GEMINI_API_KEY र Google AI Studio project जाँच गर्नुहोस्।" });
      }
    }
    return res.status(lastStatus).json({
      error: lastStatus === 404 || lastStatus === 400
        ? "Gemini TTS model उपलब्ध भएन वा request configuration अस्वीकार भयो। Google AI Studio मा TTS model access जाँच गर्नुहोस्।"
        : lastMessage
    });
  } catch (error) {
    console.error("Gemini TTS handler error:", error?.name || "UnknownError");
    return res.status(500).json({ error: "Audio बनाउन सकिएन। Gemini API key, model access र quota जाँच गर्नुहोस्।" });
  }
}
