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
    const languages = ["ne", "hi", "en"];
    const voices = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr"];
    const selectedVoice = typeof body?.voiceName === "string" ? body.voiceName : "";
    if (!voices.includes(selectedVoice)) return res.status(400).json({ error: "कृपया उपलब्ध Gemini voice मध्येबाट एउटा voice छान्नुहोस्।", code: "GEMINI_VOICE_REQUIRED", requestId });
    // Never substitute another voice: the Gemini voice ID sent by the UI is used unchanged.
    const voiceName = selectedVoice;
    const emotions = ["neutral", "emotional", "happy", "sad", "documentary"];
    const emotion = typeof body?.emotion === "string" && emotions.includes(body.emotion) ? body.emotion : "neutral";
    const voiceStyle = body?.style === "bloxu" ? "bloxu" : "standard";
    if (!text) return res.status(400).json({ error: "कृपया पढाउनुपर्ने नेपाली वा अंग्रेजी text लेख्नुहोस्।" });
    if (text.length > 8000) return res.status(413).json({ error: "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।" });
    if (!languages.includes(language)) return res.status(400).json({ error: "नेपाली, हिन्दी वा English भाषा छान्नुहोस्।" });

    // Send only the exact script supplied by the user. No narration instructions
    // or helper phrases are prepended, so the generated speech stays verbatim.
    const spokenScript = text;
    // Gemini TTS detects the spoken language from the supplied transcript.
    // Use turn-level speech metadata for accent, delivery and emotion;
    // keep the transcript itself verbatim so no instructions are spoken aloud.
    const languageLabel = { ne: "Nepali (Nepal)", hi: "Hindi", en: "English" }[language];
    const emotionByStyle = {
      neutral: "natural, clear and conversational",
      emotional: "warm, expressive and emotionally engaging",
      happy: "bright, cheerful and upbeat",
      sad: "sad, subdued and gently expressive",
      documentary: "deep, composed, authoritative documentary narration with measured pacing"
    };
    const voiceCharacterByName = {
      Charon: "Keep a rich, low-mid, warm and steady vocal presence; articulate consonants cleanly without sounding stern.",
      Fenrir: "Keep a grounded, full-bodied and confident vocal presence; use natural conversational energy, not an exaggerated announcer tone.",
      Orus: "Keep a calm, rounded and composed vocal presence; make phrasing fluid and reassuring.",
      Puck: "Keep a light, lively and flexible vocal presence; avoid childish or cartoon-like delivery.",
      Kore: "Keep a clear, smooth and expressive vocal presence; maintain warmth without becoming overly bright.",
      Aoede: "Keep a gentle, warm and melodic vocal presence; use subtle emotional nuance and clean articulation.",
      Zephyr: "Keep a fresh, clear and airy vocal presence; maintain natural warmth and avoid a thin or synthetic-sounding delivery."
    };
    const voiceCharacter = "Use the exact selected Gemini prebuilt voice, " + voiceName + ". Never imitate, clone, or substitute another voice. " +
      (voiceCharacterByName[voiceName] || "Keep the selected voice identity natural and consistent.") +
      " Aim for premium human studio narration: intimate close-mic presence, balanced resonance, smooth breath-sized phrases, natural sentence-level intonation, precise consonants and vowels, and comfortable pauses at punctuation. Avoid robotic rhythm, flat monotone, excessive theatricality, shouting, whispering, vocal fry, artificial accent changes, and clipped word endings. Keep volume and tone consistent throughout.";
    const bloxuDirection = " BLOXU SCRIPT-AWARE EMOTIONAL STORYTELLING. Before speaking, silently understand the meaning, situation, relationships and emotional arc of the supplied script; never read these instructions aloud. Do not apply one fixed sad/emotional tone to everything. Infer the feeling of each sentence and shift delivery naturally as the story changes: tenderness/love should sound intimate, affectionate and gentle; joy should sound bright and genuinely smiling; grief or loss should become softer, heavier and restrained; struggle should carry quiet strength and determination; hope should lift warmly; surprise should show genuine wonder; suspense should build with controlled tension. Follow the actual words and context rather than forcing these categories. Shape every phrase with expressive but believable pitch movement, warm female vocal colour, subtle changes in intensity, natural breath-sized pacing, meaningful pauses, and emphasis on emotionally important words. Slow down for heartfelt lines, allow a little lift on hopeful or joyful moments, and use silence/pause where the meaning needs to land. Preserve a coherent emotional journey from beginning to end; avoid flat monotone, repetitive sing-song, overacting, fake crying, shouting, and newsroom/announcer delivery. Speak naturally and lovingly, like a skilled female storyteller connecting with one listener. Keep the exact selected voice identity on every generation. Output voice only: absolutely no background music, bed, ambience, sound effects, intro or outro.";
    const speechStyle = voiceCharacter + " Speak in " + languageLabel + " with native-sounding pronunciation and natural local-language rhythm. Vocal mood: " + (emotionByStyle[emotion] || "natural and neutral") + ". Adjust pacing to the meaning: slightly brisk but fully intelligible for long informational sentences, slower for important points, and brief pauses between ideas. Read numbers, names and punctuation clearly. Keep the supplied text verbatim; do not translate, paraphrase, add, or omit any words." + (voiceStyle === "bloxu" ? bloxuDirection : " Keep the recording dry and voice-only, without background music or sound effects.");

    // Gemini is the only TTS engine. Fail clearly when no Gemini key is configured.
    if (!apiKeys.length) return res.status(503).json({ error: "Gemini TTS API key उपलब्ध छैन। कृपया configuration जाँच गर्नुहोस्।", code: "GEMINI_API_KEY_MISSING", requestId });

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
                  annotations: [{
                    type: "speech_metadata",
                    style: speechStyle
                  }]
                }]
              }],
              response_format: { type: "audio" },
              generation_config: {
                speech_config: [{ voice: voiceName }]
              }
            }),
            signal: AbortSignal.timeout(55000)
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
        return res.status(429).json({ error: "Gemini Free TTS quota वा rate limit सकिएको छ। केही समयपछि फेरि प्रयास गर्नुहोस्।", code: "GEMINI_QUOTA_OR_RATE_LIMIT", requestId });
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

    // The Interactions API returns generated audio in steps[].content[]
    // (not candidates[].content.parts as generateContent does).
    // Interactions responses may expose audio blocks through model_output
    // steps or the top-level output_audio convenience field. Do not require a
    // particular step label: accept only explicitly typed/audio-MIME payloads.
    const stepContents = (data?.steps || [])
      .flatMap(step => Array.isArray(step?.content) ? step.content : []);
    const audioPart = stepContents.find(item =>
      typeof item?.data === "string" &&
      (item?.type === "audio" ||
        String(item?.mime_type || item?.mimeType || "").toLowerCase().startsWith("audio/"))
    );
    const outputAudio = data?.output_audio || data?.outputAudio;
    const encoded = audioPart?.data ||
      (typeof outputAudio?.data === "string" ? outputAudio.data : "");
    if (!encoded) {
      const blockReason = data?.steps?.find(step => step?.type === "model_output")?.content?.find(item => item?.type === "text")?.text || data?.error?.message;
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
      const mimeType = audioPart?.mime_type || "audio/wav";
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
