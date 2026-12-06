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
    return res.status(503).json({ error: "Vercel मा GEMINI_API_KEY configure गरिएको छैन। Vercel → Settings → Environment Variables मा Production र Preview दुवैका लागि key राख्नुहोस्।" });
  }

  try {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const text = typeof body?.text === "string" ? body.text.trim() : "";
    const styles = ["bulletin", "breaking", "headline", "detailed", "documentary"];
    const style = typeof body?.style === "string" && styles.includes(body.style) ? body.style : "bulletin";
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr"];
    const voiceName = typeof body?.voiceName === "string" && voices.includes(body.voiceName) ? body.voiceName : "Charon";
    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने text लेख्नुहोस्।" });
    if (text.length > 8000) return res.status(413).json({ error: "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।" });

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

    const sendWav = wav => {
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wav.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
      return res.status(200).send(wav);
    };

    let lastStatus = 502;
    let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
    // Gemini 3.8 TTS uses generateContent. Do not route this model through
    // the Interactions API; that endpoint can return a successful empty result.
    for (const apiKey of apiKeys) {
      for (const model of ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]) {
        let response;
        let data = {};
        try {
          response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
              body: JSON.stringify({
                // Keep narration instructions separate so they are not spoken aloud.
                systemInstruction: {
                  parts: [{ text: "Read only the exact text supplied by the user. Do not add an introduction, explanation, or the words 'read the following'. " + styleGuide }]
                },
                contents: [{
                  role: "user",
                  parts: [{ text }]
                }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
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

        if (response.ok) {
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const audioPart = parts.find(part => part?.inlineData?.data || part?.inline_data?.data);
          const encoded = audioPart?.inlineData?.data || audioPart?.inline_data?.data;
          if (encoded) {
            const audioBytes = Buffer.from(encoded, "base64");
            if (audioBytes.length > 44 && audioBytes.toString("ascii", 0, 4) === "RIFF") return sendWav(audioBytes);
            if (audioBytes.length) return sendWav(makeWav(audioBytes));
          }
          lastStatus = 502;
          lastMessage = data?.promptFeedback?.blockReason
            ? "यो text मा Gemini को safety filter लागू भयो। Text जाँचेर फेरि प्रयास गर्नुहोस्।"
            : "Gemini ले audio फर्काएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।";
          continue;
        }

        lastStatus = response.status;
        lastMessage = data?.error?.message || "Gemini TTS request असफल भयो।";
        if ([401, 403].includes(lastStatus)) break;
        // A 429 on the primary TTS model must not prevent trying the free-tier fallback model.
      }
      if ([401, 403, 429].includes(lastStatus)) {
        if (apiKeys.length > 1) continue;
        if (lastStatus === 429) return res.status(429).json({ error: "Gemini API quota वा rate limit पुगेको छ। केहीबेरपछि फेरि प्रयास गर्नुहोस्।" });
        return res.status(lastStatus).json({ error: "Gemini API key मान्य छैन वा यस project लाई TTS model access छैन। Vercel को GEMINI_API_KEY र Google AI Studio project जाँच गर्नुहोस्।" });
      }
    }
    return res.status(lastStatus).json({ error: lastMessage });
  } catch (error) {
    console.error("Gemini TTS error:", error?.name || "UnknownError");
    return res.status(500).json({ error: "Audio बनाउन सकिएन। Gemini API key, model access र quota जाँच गर्नुहोस्।" });
  }
}
