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

  const apiKeys = [...new Set([
    process.env.GEMINI_API_KEY,
    process.env.SUBAS_ASSISTANCE
  ].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean))];
  if (!apiKeys.length) return res.status(503).json({ error: "Vercel मा GEMINI_API_KEY वा SUBAS_ASSISTANCE configure गरिएको छैन।" });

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
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr", "Kanchi"];
    const selectedVoice = typeof body?.voiceName === "string" && voices.includes(body.voiceName) ? body.voiceName : "Charon";
    // Kanchi is a named youthful Nepali female preset built on Gemini Zephyr.
    // Gemini currently exposes only its prebuilt voice IDs, not a separate Kanchi ID.
    const voiceName = selectedVoice === "Kanchi" ? "Zephyr" : selectedVoice;
    const emotions = ["neutral", "sad", "emotional", "crying", "comedy", "happy", "angry", "romantic", "motivational", "suspense", "whisper", "energetic", "calm", "serious"];
    const emotion = typeof body?.emotion === "string" && emotions.includes(body.emotion) ? body.emotion : "neutral";
    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने नेपाली वा अंग्रेजी text लेख्नुहोस्।" });
    if (text.length > 8000) return res.status(413).json({ error: "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।" });
    if (!languages.includes(language)) return res.status(400).json({ error: "नेपाली, हिन्दी वा English भाषा छान्नुहोस्।" });
    if (!styles.includes(style)) return res.status(400).json({ error: "समाचारको शैली छान्नुहोस्।" });

    // Send only the exact script supplied by the user. No narration instructions
    // or helper phrases are prepended, so the generated speech stays verbatim.
    const spokenScript = text;
    // Gemini TTS detects the spoken language from the supplied transcript.
    // Use turn-level speech metadata for accent, newsroom delivery and emotion;
    // keep the transcript itself verbatim so no instructions are spoken aloud.
    const languageLabel = { ne: "Nepali (Nepal)", hi: "Hindi", en: "English" }[language];
    const deliveryByStyle = {
      bulletin: "professional broadcast news bulletin, clear diction and steady pacing",
      breaking: "urgent breaking-news bulletin, firm projection and crisp pacing",
      headline: "concise headline delivery, confident and direct",
      detailed: "measured news report, articulate and informative",
      documentary: "calm documentary narration, expressive but restrained"
    };
    const emotionByStyle = {
      neutral: "natural and neutral",
      sad: "sad and subdued",
      emotional: "warm and emotional",
      crying: "tearful and trembling",
      comedy: "light and comedic",
      happy: "bright and happy",
      angry: "angry and forceful",
      romantic: "gentle and affectionate",
      motivational: "inspiring and motivational",
      suspense: "tense and suspenseful",
      whisper: "soft whisper",
      energetic: "energetic and lively",
      calm: "calm and soothing",
      serious: "serious and authoritative"
    };
    const voiceCharacter = selectedVoice === "Kanchi" ? "Use a youthful, bright, natural young adult female voice with clear Nepali pronunciation" : "Use a natural voice with clear pronunciation";
    const speechStyle = `${voiceCharacter}. Speak in ${languageLabel}. Use a ${deliveryByStyle[style] || "natural conversational"} delivery; vocal mood: ${emotionByStyle[emotion] || "natural and neutral"}. Do not translate, paraphrase, add, or omit any words.`;

    let data = null;
    let lastStatus = 502;
    let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
    for (let index = 0; index < apiKeys.length; index++) {
      let response;
      try {
        response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKeys[index] },
            body: JSON.stringify({
              model: "gemini-3.8-flash-lite-tts",
              input: [{
                type: "user_input",
                content: [{
                  type: "text",
                  text: spokenScript,
                  annotations: [{ type: "speech_metadata", style: speechStyle }]
                }]
              }],
              response_format: { type: "audio" },
              generation_config: { speech_config: [{ voice: voiceName }] }
            }),
            signal: AbortSignal.timeout(42000)
          }
        );
      } catch (error) {
        lastStatus = error?.name === "TimeoutError" ? 504 : 502;
        lastMessage = error?.name === "TimeoutError" ? "Audio बनाउन धेरै समय लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।" : "Gemini सेवा सँग जडान हुन सकेन।";
        continue;
      }
      data = await response.json().catch(() => ({}));
      if (response.ok) break;
      lastStatus = response.status;
      lastMessage = data?.error?.message || "Gemini TTS request असफल भयो।";
      // A stale/invalid primary key can be reported as HTTP 400 by the
      // Gemini Developer API. Try the configured backup key for explicit
      // authentication/key failures, while keeping ordinary malformed-input
      // errors (and oversized requests) from being retried unnecessarily.
      const keyFailure = /api.?key|invalid.?key|authentication|unauthorized|permission|access denied/i.test(lastMessage);
      const shouldTryBackup = index < apiKeys.length - 1 &&
        (response.status !== 400 || keyFailure) &&
        response.status !== 413;
      if (shouldTryBackup) continue;
      return res.status(lastStatus).json({ error: lastMessage });
    }

    const audioOutput = (data?.steps || [])
      .flatMap(step => step?.content || [])
      .filter(item => item?.type === "audio" && item?.data)
      .at(-1);
    // Keep a compatibility fallback for older generateContent-shaped responses.
    const legacyPart = (data?.candidates?.[0]?.content?.parts || [])
      .find(p => p?.inlineData?.data || p?.inline_data?.data);
    const encoded = audioOutput?.data || legacyPart?.inlineData?.data || legacyPart?.inline_data?.data;
    if (!encoded) {
      const apiMessage = data?.error?.message || data?.message;
      return res.status(502).json({ error: apiMessage || "Gemini TTS ले audio फर्काएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।" });
    }

    const audioBytes = Buffer.from(encoded, "base64");
    if (!audioBytes.length || audioBytes.length < 46) {
      return res.status(502).json({ error: "AI ले खाली वा अपूर्ण audio फर्कायो। फेरि Generate गर्नुहोस्।" });
    }

    // Unary Gemini 3.8 TTS responses are already complete WAV files.
    // Preserve those bytes exactly: wrapping a WAV file as PCM a second time
    // corrupts the header and can damage playback near the end of the recording.
    const isCompleteWav =
      audioBytes.toString("ascii", 0, 4) === "RIFF" &&
      audioBytes.toString("ascii", 8, 12) === "WAVE";
    let wav;
    if (isCompleteWav) {
      const declaredSize = audioBytes.readUInt32LE(4) + 8;
      if (declaredSize > audioBytes.length || declaredSize < 44) {
        return res.status(502).json({ error: "Gemini बाट आएको WAV audio अपूर्ण छ। फेरि Generate गर्नुहोस्।" });
      }
      // Do not fade, trim, resample or rewrite the generated WAV.
      wav = audioBytes.subarray(0, declaredSize);
    } else {
      // Compatibility fallback for headerless 16-bit little-endian PCM.
      const mimeType = part?.inlineData?.mimeType || part?.inline_data?.mime_type || "";
      const rateMatch = /(?:rate|sample-rate)\s*=\s*(\d+)/i.exec(mimeType);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      const channels = 1;
      const bitsPerSample = 16;
      if (![24000, 48000].includes(sampleRate) || audioBytes.length % 2 !== 0) {
        return res.status(502).json({ error: "Gemini audio को format बुझ्न सकिएन। फेरि Generate गर्नुहोस्।" });
      }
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
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
    return res.status(200).send(wav);
  } catch (error) {
    console.error("Gemini TTS error:", error);
    return res.status(500).json({ error: error?.name === "TimeoutError" ? "Audio बनाउन समय लाग्यो। छोटो text राखेर प्रयास गर्नुहोस्।" : "Audio बनाउन सकिएन। API key, model access र quota जाँच गर्नुहोस्।" });
  }
}
