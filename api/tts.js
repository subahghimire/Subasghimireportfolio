async function sendFreeGoogleTranslateAudio(res, text, language, requestId) {
  // Google Translate's public web TTS endpoint (used by the open-source gTTS
  // project). This is an undocumented fallback, not a guaranteed SLA service.
  // It requires no API key and speaks only the supplied script.
  const chunks = [];
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i += 180) chunks.push(chars.slice(i, i + 180).join(""));
  const audioParts = [];
  try {
    for (let i = 0; i < chunks.length; i += 4) {
      const batch = chunks.slice(i, i + 4);
      const results = await Promise.all(batch.map(async chunk => {
        const params = new URLSearchParams({
          ie: "UTF-8", q: chunk, tl: language, client: "tw-ob", ttsspeed: "1"
        });
        const response = await fetch("https://translate.google.com/translate_tts?" + params.toString(), {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; SubasNewsVoice/1.0)",
            "Referer": "https://translate.google.com/"
          },
          signal: AbortSignal.timeout(18000)
        });
        if (!response.ok) throw new Error("Google Translate TTS HTTP " + response.status);
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length < 100) throw new Error("Google Translate TTS returned empty audio");
        const header = bytes.subarray(0, 3).toString("ascii");
        const hasMpegFrame = bytes.length > 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
        if (header !== "ID3" && !hasMpegFrame) throw new Error("Google Translate TTS returned a non-MP3 response");
        return bytes;
      }));
      audioParts.push(...results);
    }
    const mp3 = Buffer.concat(audioParts);
    if (mp3.length < 100) throw new Error("Fallback audio is empty");
    console.info("[tts] Free fallback audio generated", {
      requestId, provider: "google-translate-web-tts", chunks: chunks.length, bytes: mp3.length, language
    });
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(mp3.length));
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.mp3"');
    res.setHeader("X-TTS-Provider", "free-fallback");
    return res.status(200).send(mp3);
  } catch (error) {
    console.error("[tts] Free fallback failed", {
      requestId, provider: "google-translate-web-tts",
      errorName: error?.name || "Error", message: String(error?.message || "").slice(0, 180)
    });
    return res.status(503).json({
      error: "निःशुल्क वैकल्पिक TTS सेवा अहिले उपलब्ध भएन। केहीबेरपछि फेरि प्रयास गर्नुहोस्।",
      code: "FREE_TTS_TEMPORARILY_UNAVAILABLE", requestId
    });
  }
}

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

  const requestId = `tts-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  res.setHeader("X-Request-Id", requestId);
  const apiKeys = [...new Set([
    process.env.GEMINI_API_KEY,
    process.env.SUBAS_ASSISTANCE
  ].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean))];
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

    // Free no-key fallback keeps basic script-to-audio working when Gemini
    // keys are absent or the Free Tier quota is exhausted.
    if (!apiKeys.length) return await sendFreeGoogleTranslateAudio(res, spokenScript, language, requestId);

    let data = null;
    let lastStatus = 502;
    let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
    for (let index = 0; index < apiKeys.length; index++) {
      let response;
      try {
        response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent",
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKeys[index] },
            body: JSON.stringify({
              contents: [{
                role: "user",
                parts: [{
                  text: spokenScript,
                  speechMetadata: { style: speechStyle }
                }]
              }],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: { voiceConfig: { voice: voiceName } }
              }
            }),
            signal: AbortSignal.timeout(42000)
          }
        );
      } catch (error) {
        lastStatus = error?.name === "TimeoutError" ? 504 : 502;
        lastMessage = error?.name === "TimeoutError" ? "Audio बनाउन धेरै समय लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।" : "Gemini सेवा सँग जडान हुन सकेन।";
        console.error("[tts] Gemini network failure", {
          requestId, keySlot: index === 0 ? "primary" : "backup",
          errorName: error?.name || "Error", model: "gemini-3.8-flash-lite-tts",
          language, voiceName, textLength: text.length
        });
        continue;
      }
      data = await response.json().catch(() => ({}));
      if (response.ok) break;
      lastStatus = response.status;
      lastMessage = data?.error?.message || "Gemini TTS request असफल भयो।";
      console.error("[tts] Gemini API rejected request", {
        requestId, keySlot: index === 0 ? "primary" : "backup",
        httpStatus: response.status, googleStatus: data?.error?.status || null,
        googleCode: data?.error?.code || null, message: String(lastMessage).slice(0, 500),
        model: "gemini-3.8-flash-lite-tts", language, voiceName, textLength: text.length
      });
      // A stale/invalid primary key can be reported as HTTP 400 by the
      // Gemini Developer API. Try the configured backup key for explicit
      // authentication/key failures, while keeping ordinary malformed-input
      // errors (and oversized requests) from being retried unnecessarily.
      const keyFailure = /api.?key|invalid.?key|authentication|unauthorized|permission|access denied/i.test(lastMessage);
      const shouldTryBackup = index < apiKeys.length - 1 &&
        (response.status !== 400 || keyFailure) &&
        response.status !== 413;
      if (response.status === 429) {
        return await sendFreeGoogleTranslateAudio(res, spokenScript, language, requestId);
      }
      if (shouldTryBackup) continue;
      const lowerMessage = String(lastMessage).toLowerCase();
      const code = lastStatus === 429 ? "GEMINI_QUOTA_OR_RATE_LIMIT"
        : (lastStatus === 401 || lastStatus === 403 || /api.?key|invalid.?key|authentication|unauthorized|permission|access denied/.test(lowerMessage)) ? "GEMINI_AUTH_OR_PERMISSION"
        : lastStatus === 404 ? "GEMINI_MODEL_OR_ENDPOINT_NOT_FOUND"
        : lastStatus === 400 ? "GEMINI_BAD_REQUEST"
        : lastStatus === 504 ? "GEMINI_TIMEOUT"
        : "GEMINI_REQUEST_FAILED";
      return res.status(lastStatus).json({ error: lastMessage, code, requestId });
    }

    // If every configured key failed before Gemini returned a JSON response,
    // preserve the real network/timeout status instead of reporting "no audio".
    if (!data) {
      const code = lastStatus === 504 ? "GEMINI_TIMEOUT" : "GEMINI_NETWORK_FAILURE";
      console.error("[tts] No response received from Gemini", {
        requestId, lastStatus, code, model: "gemini-3.8-flash-lite-tts",
        language, voiceName, textLength: text.length
      });
      return res.status(lastStatus).json({ error: lastMessage, code, requestId });
    }

    const part = (data?.candidates?.[0]?.content?.parts || [])
      .find(p => p?.inlineData?.data || p?.inline_data?.data);
    const encoded = part?.inlineData?.data || part?.inline_data?.data;
    if (!encoded) {
      const blockReason = data?.promptFeedback?.blockReason;
      const apiMessage = data?.error?.message || data?.message;
      console.error("[tts] Gemini response contained no audio", {
        requestId, model: "gemini-3.8-flash-lite-tts",
        blockReason: blockReason || null,
        finishReason: data?.candidates?.[0]?.finishReason || null,
        candidateCount: data?.candidates?.length || 0,
        language, voiceName, textLength: text.length
      });
      return res.status(502).json({
        error: apiMessage || (blockReason
          ? "Gemini ले यो text audio मा बदल्न अस्वीकार गर्‍यो: " + blockReason
          : "Gemini TTS ले audio फर्काएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"),
        code: "GEMINI_NO_AUDIO", requestId
      });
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

    console.info("[tts] Audio generated successfully", {
      requestId, model: "gemini-3.8-flash-lite-tts",
      bytes: wav.length, wav: true, voiceName, language,
      durationMs: Date.now() - Number.parseInt(requestId.split("-")[1], 36)
    });
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Length", String(wav.length));
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
    return res.status(200).send(wav);
  } catch (error) {
    console.error("[tts] Unhandled TTS failure", {
      requestId, errorName: error?.name || "Error",
      message: String(error?.message || "unknown").slice(0, 500),
      model: "gemini-3.8-flash-lite-tts"
    });
    return res.status(500).json({
      error: error?.name === "TimeoutError" ? "Audio बनाउन समय लाग्यो। छोटो text राखेर प्रयास गर्नुहोस्।" : "Audio बनाउन सकिएन। Vercel runtime log मा request ID सहित कारण टिपिएको छ।",
      code: error?.name === "TimeoutError" ? "GEMINI_TIMEOUT" : "TTS_INTERNAL_ERROR",
      requestId
    });
  }
}
