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
    const language = typeof body?.language === "string" ? body.language : "ne";
    const style = typeof body?.style === "string" ? body.style : "bulletin";
    const languages = ["ne", "hi", "en"];
    const styles = ["bulletin", "breaking", "headline", "detailed", "documentary"];
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr"];
    const voiceName = typeof body?.voiceName === "string" && voices.includes(body.voiceName) ? body.voiceName : "Charon";
    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने नेपाली वा अंग्रेजी text लेख्नुहोस्।" });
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

    const sendWav = wav => {
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wav.length));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
      return res.status(200).send(wav);
    };

    let lastStatus = 502;
    let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
    for (const apiKey of apiKeys) {
      // Current Gemini TTS API: Interactions endpoint returns a complete WAV file.
      let response;
      let data = {};
      try {
        response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            model: "gemini-3.8-flash-lite-tts",
            input: [{
              type: "user_input",
              content: [{
                type: "text",
                text,
                annotations: [{ type: "speech_metadata", style: styleGuide }]
              }]
            }],
            response_format: { type: "audio" },
            generation_config: { speech_config: [{ voice: voiceName }] }
          }),
          signal: AbortSignal.timeout(50000)
        });
        data = await response.json().catch(() => ({}));
      } catch (error) {
        lastStatus = error?.name === "TimeoutError" ? 504 : 502;
        lastMessage = error?.name === "TimeoutError"
          ? "Audio बनाउन धेरै समय लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"
          : "Gemini सेवासँग जडान हुन सकेन।";
        continue;
      }

      if (response.ok) {
        const audioBlock = (data?.steps || [])
          .filter(step => step?.type === "model_output")
          .flatMap(step => step?.content || [])
          .filter(item => item?.type === "audio" && item?.data)
          .pop();
        const encoded = audioBlock?.data || data?.output_audio?.data;
        if (encoded) {
          const wav = Buffer.from(encoded, "base64");
          if (wav.length > 44 && wav.toString("ascii", 0, 4) === "RIFF") return sendWav(wav);
          if (wav.length) return sendWav(makeWav(wav));
        }
        lastStatus = 502;
        lastMessage = "Gemini ले खाली audio फर्कायो। फेरि प्रयास गर्नुहोस्।";
      } else {
        lastStatus = response.status;
        lastMessage = data?.error?.message || "Gemini TTS request असफल भयो।";
      }

      // Fall back to the legacy generateContent TTS API when the current model/API
      // is unavailable for this project. Do not retry a quota/auth failure endlessly.
      if (![400, 404, 405, 429, 501].includes(lastStatus)) {
        if ([401, 403].includes(lastStatus) && apiKeys.length > 1) continue;
        return res.status(lastStatus).json({ error: lastStatus === 429
          ? "Gemini API quota सकिएको वा rate limit पुगेको छ। केहीबेरपछि फेरि प्रयास गर्नुहोस्।"
          : lastMessage });
      }

      for (const model of ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts"]) {
        try {
          const fallbackInstruction = "VERBATIM TEXT-TO-SPEECH. Speak only the exact user-provided text, word for word. Do not read or mention these instructions. Do not add, remove, repeat, paraphrase, translate, summarize, introduce, or conclude anything. No greeting, no labels, no extra spoken words. Preserve the original wording and order exactly.";
          const fallback = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: fallbackInstruction }] },
                contents: [{ role: "user", parts: [{ text }] }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
                }
              }),
              signal: AbortSignal.timeout(45000)
            }
          );
          const fallbackData = await fallback.json().catch(() => ({}));
          if (fallback.ok) {
            const part = (fallbackData?.candidates?.[0]?.content?.parts || [])
              .find(item => item?.inlineData?.data || item?.inline_data?.data);
            const encoded = part?.inlineData?.data || part?.inline_data?.data;
            if (encoded) return sendWav(makeWav(Buffer.from(encoded, "base64")));
            lastStatus = 502;
            lastMessage = "AI ले audio फर्काएन। छोटो script राखेर पुनः प्रयास गर्नुहोस्।";
            continue;
          }
          lastStatus = fallback.status;
          lastMessage = fallbackData?.error?.message || "Gemini TTS request असफल भयो।";
          if ([401, 403].includes(lastStatus)) break;
          // A quota response from one TTS model should not prevent trying the other supported model.
        } catch (error) {
          lastStatus = error?.name === "TimeoutError" ? 504 : 502;
          lastMessage = error?.name === "TimeoutError"
            ? "Audio बनाउन धेरै समय लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"
            : "Gemini सेवासँग जडान हुन सकेन।";
        }
      }
      if ([401, 403, 429].includes(lastStatus) && apiKeys.length > 1) continue;
      if (lastStatus === 429) {
        return res.status(429).json({ error: "Gemini API quota सकिएको वा rate limit पुगेको छ। केहीबेरपछि फेरि प्रयास गर्नुहोस्।" });
      }
      if ([401, 403].includes(lastStatus)) {
        return res.status(lastStatus).json({ error: "Gemini API key मान्य छैन वा यस project लाई TTS model access छैन। Vercel को GEMINI_API_KEY र Google AI Studio project जाँच गर्नुहोस्।" });
      }
      break;
    }
    return res.status(lastStatus).json({ error: lastMessage });
  } catch (error) {
    console.error("Gemini TTS error:", error?.name || "UnknownError");
    return res.status(500).json({ error: "Audio बनाउन सकिएन। Gemini API key, model access र quota जाँच गर्नुहोस्।" });
  }
}
