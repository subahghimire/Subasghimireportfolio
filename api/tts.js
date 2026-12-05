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
    return res.status(503).json({ error: "Vercel Production मा GEMINI_API_KEY वा SUBAS_ASSISTANCE राखिएको छैन।" });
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

    const languageName = language === "ne" ? "Nepali" : language === "hi" ? "Hindi" : "English";
    const styleGuide = {
      bulletin: "Deliver as a clear, professional television news bulletin.",
      breaking: "Deliver as urgent breaking news, energetic and serious but not sensational.",
      headline: "Deliver crisp headline-style news with clear pauses between headlines.",
      detailed: "Deliver as a detailed news report, measured pace and clear emphasis on facts.",
      documentary: "Deliver as a documentary news narration, warm, steady and authoritative."
    }[style];
    // Keep the spoken text separate from delivery instructions. If instructions are
    // included in the user content, TTS may read them aloud (e.g. "Read the following").
    const speechInstruction = "Speak only the exact text supplied in the user message, in " + languageName + ". " + styleGuide +
      " Use natural pronunciation, clear diction and medium pace. Do not say or describe these instructions. Do not add an introduction, labels, or extra words.";


    // Use stable Gemini 3.8 TTS, with the lower-latency Lite model as fallback.
    const models = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
    let audioData = null;
    let audioMimeType = "";
    let lastStatus = 502;
    let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
    const deadline = Date.now() + 48000;

    for (const apiKey of apiKeys) {
      let keyRejected = false;
      for (const model of models) {
        const remaining = deadline - Date.now();
        if (remaining < 1500) break;
        let response;
        try {
          response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
            {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: speechInstruction }] },
                contents: [{ role: "user", parts: [{ text }] }],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: { prebuiltVoiceConfig: { voiceName } }
                  }
                }
              }),
              signal: AbortSignal.timeout(Math.min(22000, remaining))
            }
          );
        } catch (error) {
          lastStatus = error?.name === "TimeoutError" ? 504 : 502;
          lastMessage = error?.name === "TimeoutError"
            ? "Gemini TTS ले समयमै जवाफ दिएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"
            : "Gemini सेवासँग जडान हुन सकेन।";
          continue;
        }

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          lastStatus = response.status;
          lastMessage = data?.error?.message || ("Gemini TTS request असफल भयो (" + response.status + ")।");
          if (response.status === 401 || response.status === 403) {
            keyRejected = true;
            break;
          }
          // A model can be unavailable for a key/project; try the fallback model.
          continue;
        }

        const parts = data?.candidates?.flatMap(candidate => candidate?.content?.parts || []) || [];
        const part = parts.find(item => item?.inlineData?.data || item?.inline_data?.data);
        const encoded = part?.inlineData?.data || part?.inline_data?.data;
        if (encoded) {
          audioData = encoded;
          audioMimeType = part?.inlineData?.mimeType || part?.inline_data?.mime_type || "";
          break;
        }
        lastStatus = 502;
        lastMessage = data?.promptFeedback?.blockReason
          ? "Gemini ले यो text audio मा बदल्न अस्वीकार गर्‍यो: " + data.promptFeedback.blockReason
          : "Gemini ले audio फर्काएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।";
      }
      if (audioData) break;
      if (keyRejected) continue;
    }

    if (!audioData) {
      const safeMessage = /API key not valid|API_KEY_INVALID|invalid api key/i.test(lastMessage)
        ? "Vercel Production को Gemini API key अमान्य छ। नयाँ valid Gemini API key राखेर Production redeploy गर्नुपर्छ।"
        : lastMessage;
      return res.status(lastStatus).json({ error: safeMessage });
    }

    const audio = Buffer.from(audioData, "base64");
    if (!audio.length) return res.status(502).json({ error: "AI ले खाली audio फर्कायो।" });

    // Some providers return a complete WAV; otherwise Gemini returns raw 16-bit PCM.
    let wav = audio;
    if (!(audio.length >= 12 && audio.toString("ascii", 0, 4) === "RIFF" && audio.toString("ascii", 8, 12) === "WAVE")) {
      const rateMatch = audioMimeType.match(/rate=(\d+)/i);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      const channels = 1;
      const bitsPerSample = 16;
      const byteRate = sampleRate * channels * bitsPerSample / 8;
      wav = Buffer.alloc(44 + audio.length);
      wav.write("RIFF", 0);
      wav.writeUInt32LE(36 + audio.length, 4);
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
      wav.writeUInt32LE(audio.length, 40);
      audio.copy(wav, 44);
    }

    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Length", String(wav.length));
    res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
    return res.status(200).send(wav);
  } catch (error) {
    console.error("Gemini TTS error:", error);
    return res.status(500).json({
      error: error?.name === "TimeoutError"
        ? "Audio बनाउन समय लाग्यो। छोटो text राखेर फेरि प्रयास गर्नुहोस्।"
        : "Audio बनाउन सकिएन। Gemini API key, model access र quota जाँच गर्नुहोस्।"
    });
  }
}
