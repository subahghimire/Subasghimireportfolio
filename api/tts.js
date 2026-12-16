const MODEL = "gemini-3.8-flash-lite-tts";
const MAX_TEXT = 8000;
const VOICES = ["Charon", "Fenrir", "Orus", "Puck", "Kore", "Aoede", "Zephyr", "Kanchi"];
const LANGUAGES = { ne: "Nepali (Nepal)", hi: "Hindi", en: "English" };
const STYLES = {
  bulletin: "professional broadcast news bulletin, clear diction and steady pacing",
  breaking: "urgent breaking-news bulletin, firm projection and crisp pacing",
  headline: "concise headline delivery, confident and direct",
  detailed: "measured news report, articulate and informative",
  documentary: "calm documentary narration, expressive but restrained"
};
const EMOTIONS = {
  neutral: "natural and neutral", sad: "sad and subdued", emotional: "warm and emotional",
  crying: "tearful and trembling", comedy: "light and comedic", happy: "bright and happy",
  angry: "angry and forceful", romantic: "gentle and affectionate",
  motivational: "inspiring and motivational", suspense: "tense and suspenseful",
  whisper: "soft whisper", energetic: "energetic and lively", calm: "calm and soothing",
  serious: "serious and authoritative"
};

function sendError(res, status, error, code, requestId) {
  return res.status(status).json({ error, code, requestId });
}

function pcmToWav(pcm, sampleRate = 24000, channels = 1, bits = 16) {
  if (bits !== 16 || ![16000, 22050, 24000, 44100, 48000].includes(sampleRate) ||
      pcm.length < 2 || pcm.length % 2 !== 0) return null;
  const bytesPerSample = bits / 8;
  const wav = Buffer.alloc(44 + pcm.length);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
  wav.writeUInt16LE(channels * bytesPerSample, 32);
  wav.writeUInt16LE(bits, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(pcm.length, 40);
  pcm.copy(wav, 44);
  return wav;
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
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const requestId = "tts-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  res.setHeader("X-Request-Id", requestId);
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const language = typeof body?.language === "string" ? body.language : "ne";
  const style = typeof body?.style === "string" && STYLES[body.style] ? body.style : "bulletin";
  const emotion = typeof body?.emotion === "string" && EMOTIONS[body.emotion] ? body.emotion : "neutral";
  const requestedVoice = typeof body?.voiceName === "string" && VOICES.includes(body.voiceName) ? body.voiceName : "Charon";
  const voice = requestedVoice === "Kanchi" ? "Zephyr" : requestedVoice;

  if (!text) return sendError(res, 400, "कृपया पढाउनुपर्ने text लेख्नुहोस्।", "TTS_TEXT_REQUIRED", requestId);
  if (text.length > MAX_TEXT) return sendError(res, 413, "एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।", "TTS_TEXT_TOO_LONG", requestId);
  if (!LANGUAGES[language]) return sendError(res, 400, "नेपाली, हिन्दी वा English भाषा छान्नुहोस्।", "TTS_LANGUAGE_INVALID", requestId);

  const apiKeys = [...new Set([
    process.env.GEMINI_API_KEY,
    process.env.SUBAS_ASSISTANCE,
    process.env.GEMINI_API_KEY_BACKUP
  ].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean))];
  if (!apiKeys.length) {
    console.error("[tts] Missing API key", { requestId, model: MODEL });
    return sendError(res, 503, "Vercel Environment Variables मा GEMINI_API_KEY वा SUBAS_ASSISTANCE राखिएको छैन।", "TTS_API_KEY_MISSING", requestId);
  }

  const speechPrompt = [
    "Read the transcript below exactly as written.",
    "Do not translate, summarize, paraphrase, add, omit, or announce any instruction or heading.",
    "Language: " + LANGUAGES[language] + ".",
    "Delivery: " + STYLES[style] + ".",
    "Emotion: " + EMOTIONS[emotion] + ".",
    "Use clear pronunciation and natural pauses.",
    "Only speak the transcript after the label TRANSCRIPT. Do not speak the label.",
    "TRANSCRIPT:",
    text
  ].join("\n");

  let lastStatus = 502;
  let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
  let lastCode = "GEMINI_REQUEST_FAILED";

  for (let index = 0; index < apiKeys.length; index++) {
    let response;
    try {
      // Gemini 3.8 TTS is called through the Interactions API. Its speech_config
      // is an array of {voice} entries and audio is returned in output_audio.
      response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKeys[index]
        },
        body: JSON.stringify({
          model: MODEL,
          input: speechPrompt,
          response_format: { type: "audio" },
          generation_config: { speech_config: [{ voice }] }
        }),
        signal: AbortSignal.timeout(50000)
      });
    } catch (error) {
      lastStatus = error?.name === "TimeoutError" ? 504 : 502;
      lastMessage = error?.name === "TimeoutError"
        ? "Audio बनाउन धेरै समय लाग्यो। छोटो script राखेर फेरि प्रयास गर्नुहोस्।"
        : "Gemini सेवासँग जडान हुन सकेन।";
      lastCode = error?.name === "TimeoutError" ? "GEMINI_TIMEOUT" : "GEMINI_NETWORK_FAILURE";
      console.error("[tts] Network failure", { requestId, keySlot: index, errorName: error?.name, model: MODEL });
      continue;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      lastStatus = response.status;
      lastMessage = data?.error?.message || data?.message || "Gemini TTS request असफल भयो।";
      lastCode = response.status === 429 ? "GEMINI_QUOTA_OR_RATE_LIMIT"
        : [401, 403].includes(response.status) ? "GEMINI_AUTH_OR_PERMISSION"
        : response.status === 404 ? "GEMINI_MODEL_OR_ENDPOINT_NOT_FOUND"
        : response.status >= 500 ? "GEMINI_UPSTREAM_ERROR" : "GEMINI_REQUEST_FAILED";
      console.error("[tts] API rejected request", {
        requestId, keySlot: index, httpStatus: response.status,
        message: String(lastMessage).slice(0, 350), model: MODEL, language, voice
      });
      const retryable = [401, 403, 429, 500, 502, 503, 504].includes(response.status);
      if (index < apiKeys.length - 1 && retryable) continue;
      return sendError(res, lastStatus, lastMessage, lastCode, requestId);
    }

    const encoded = data?.output_audio?.data ||
      data?.outputAudio?.data ||
      data?.output?.find?.(item => item?.type === "audio")?.data;
    if (typeof encoded !== "string" || !encoded) {
      console.error("[tts] No audio payload", {
        requestId, model: MODEL, status: data?.status || null,
        outputKeys: Object.keys(data || {})
      });
      return sendError(res, 502, "Gemini ले audio फर्काएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।", "GEMINI_NO_AUDIO", requestId);
    }

    const audioBytes = Buffer.from(encoded, "base64");
    if (audioBytes.length < 46) {
      return sendError(res, 502, "AI ले खाली वा अपूर्ण audio फर्कायो। फेरि Generate गर्नुहोस्।", "GEMINI_AUDIO_INCOMPLETE", requestId);
    }

    const mimeType = String(data?.output_audio?.mime_type || data?.outputAudio?.mimeType || "").toLowerCase();
    const isWav = audioBytes.toString("ascii", 0, 4) === "RIFF" &&
      audioBytes.toString("ascii", 8, 12) === "WAVE";
    let wav;
    if (isWav) {
      const declaredSize = audioBytes.readUInt32LE(4) + 8;
      if (declaredSize < 44 || declaredSize > audioBytes.length) {
        return sendError(res, 502, "Gemini बाट आएको WAV audio अपूर्ण छ। फेरि Generate गर्नुहोस्।", "GEMINI_AUDIO_INCOMPLETE", requestId);
      }
      wav = audioBytes.subarray(0, declaredSize);
    } else {
      const rateMatch = /(?:rate|sample-rate)\s*=\s*(\d+)/i.exec(mimeType);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      wav = pcmToWav(audioBytes, sampleRate);
      if (!wav) {
        console.error("[tts] Unsupported audio payload", { requestId, mimeType, bytes: audioBytes.length });
        return sendError(res, 502, "Gemini बाट आएको audio format समर्थित छैन।", "GEMINI_AUDIO_FORMAT_UNSUPPORTED", requestId);
      }
    }

    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Length", String(wav.length));
    res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
    console.info("[tts] Generated audio", { requestId, model: MODEL, bytes: wav.length, language, voice });
    return res.status(200).send(wav);
  }

  console.error("[tts] All configured API keys failed", { requestId, model: MODEL, lastStatus, lastCode });
  return sendError(res, lastStatus, lastMessage, lastCode, requestId);
}
