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
    return res.status(503).json({
      error: "Vercel मा GEMINI_API_KEY configure गरिएको छैन। Vercel → Settings → Environment Variables मा Production key राख्नुहोस्।"
    });
  }

  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }

    // Pass only the exact text the user entered. No extra spoken instruction is added.
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr"];
    const voiceName = typeof body?.voiceName === "string" && voices.includes(body.voiceName)
      ? body.voiceName
      : "Charon";

    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने text लेख्नुहोस्।" });
    if (text.length > 8000) {
      return res.status(413).json({ error: "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।" });
    }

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

    const sendWav = wav => {
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wav.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
      return res.status(200).send(wav);
    };

    const models = ["gemini-3.8-flash-tts", "gemini-3.1-flash-tts-preview"];
    let lastStatus = 502;
    let lastMessage = "Gemini ले audio फर्काएन।";
    let sawQuotaError = false;
    let sawAuthError = false;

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
              // api/tts.js is configured for 60s in vercel.json; leave time to return the WAV.
              signal: AbortSignal.timeout(50000)
            }
          );
          data = await response.json().catch(() => ({}));
        } catch (error) {
          lastStatus = error?.name === "TimeoutError" ? 504 : 502;
          lastMessage = error?.name === "TimeoutError"
            ? "Gemini बाट audio आउन ५० सेकेन्डभन्दा बढी लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"
            : "Gemini सेवासँग जडान हुन सकेन। Internet वा API सेवा जाँच गर्नुहोस्।";
          console.error("[api/tts] Gemini request failed", {
            model,
            errorName: error?.name || "UnknownError"
          });
          continue;
        }

        const parts = Array.isArray(data?.candidates)
          ? data.candidates.flatMap(candidate =>
              Array.isArray(candidate?.content?.parts) ? candidate.content.parts : []
            )
          : [];
        const audioPart = parts.find(part =>
          (typeof part?.inlineData?.data === "string" && part.inlineData.data) ||
          (typeof part?.inline_data?.data === "string" && part.inline_data.data)
        );
        const encoded = audioPart?.inlineData?.data || audioPart?.inline_data?.data;

        if (response.ok && encoded) {
          const audioBytes = Buffer.from(encoded, "base64");
          if (audioBytes.length > 44 && audioBytes.toString("ascii", 0, 4) === "RIFF") {
            return sendWav(audioBytes);
          }
          if (audioBytes.length > 44) return sendWav(makeWav(audioBytes));
          lastStatus = 502;
          lastMessage = "Gemini ले खाली वा अपूरो audio फर्कायो। फेरि प्रयास गर्नुहोस्।";
          continue;
        }

        lastStatus = response.status || 502;
        const apiMessage = data?.error?.message;
        const blockReason = data?.promptFeedback?.blockReason;
        const finishReason = data?.candidates?.[0]?.finishReason;
        if (blockReason) {
          lastMessage = "Gemini ले यो text लाई आफ्नो content-safety नियमका कारण audio बनाउन रोकेको छ।";
          console.error("[api/tts] Audio blocked", { model, blockReason });
          return res.status(422).json({ error: lastMessage });
        }

        lastMessage = typeof apiMessage === "string" && apiMessage
          ? apiMessage.slice(0, 500)
          : finishReason
            ? `Gemini ले audio दिएन (finishReason: ${finishReason})।`
            : "Gemini ले audio part फर्काएन।";

        console.error("[api/tts] Gemini returned no audio", {
          model,
          httpStatus: response.status,
          finishReason: finishReason || null,
          apiStatus: data?.error?.status || null,
          apiCode: data?.error?.code || null
        });

        if ([401, 403].includes(response.status)) {
          sawAuthError = true;
          break;
        }
        if (response.status === 429) {
          sawQuotaError = true;
          break;
        }
        // Try the supported backup model only when this request did not produce audio.
      }
      if (sawQuotaError || sawAuthError) continue;
    }

    if (sawQuotaError) {
      return res.status(429).json({
        error: "Gemini API quota वा rate limit पुगेको छ। केहीबेरपछि फेरि प्रयास गर्नुहोस्।"
      });
    }
    if (sawAuthError) {
      return res.status(403).json({
        error: "Gemini API key मान्य छैन वा यस project लाई TTS model access छैन। Vercel को GEMINI_API_KEY र Google AI Studio project जाँच गर्नुहोस्।"
      });
    }
    return res.status(lastStatus >= 400 && lastStatus <= 599 ? lastStatus : 502).json({
      error: lastMessage
    });
  } catch (error) {
    console.error("[api/tts] Unexpected error", { errorName: error?.name || "UnknownError" });
    return res.status(500).json({
      error: "Audio बनाउन सकिएन। Gemini API key, TTS model access र quota जाँच गर्नुहोस्।"
    });
  }
}
