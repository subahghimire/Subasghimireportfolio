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

  // Keep all instructions outside the spoken content. The TTS model must
  // receive only the user's exact transcript as its audio-generation input.
  const speechGuidance = [
    "Speak only the user's transcript from the message content.",
    "Do not say any instruction, preface, label, or explanation.",
    "Do not add words, translate, summarize, or paraphrase.",
    "Language: " + LANGUAGES[language] + ".",
    "Delivery: " + STYLES[style] + ".",
    "Emotion: " + EMOTIONS[emotion] + ".",
    "Use clear pronunciation and natural pauses."
  ].join("\n");

  let lastStatus = 502;
  let lastMessage = "Gemini TTS बाट audio प्राप्त भएन।";
  let lastCode = "GEMINI_REQUEST_FAILED";

  for (let index = 0; index < apiKeys.length; index++) {
    let response;
    try {
      const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" +
        MODEL + ":generateContent?key=" + encodeURIComponent(apiKeys[index]);
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: speechGuidance }] },
          contents: [{ role: "user", parts: [{ text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { voice: voice } }
          }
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
      if (index < apiKeys.length - 1) continue;
      return sendError(res, lastStatus, lastMessage, lastCode, requestId);
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const upstreamMessage = data?.error?.message || "Gemini TTS request असफल भयो।";
      lastStatus = response.status;
      lastMessage = response.status === 429
        ? "Gemini Free Tier को quota वा rate limit पुगेको छ। केही समयपछि फेरि प्रयास गर्नुहोस्।"
        : response.status === 403
        ? "Gemini API ले यो key/account लाई TTS access दिएन। AI Studio मा Free Tier access र account verification जाँच्नुहोस्।"
        : response.status === 404
        ? "Gemini TTS model वा API endpoint भेटिएन।"
        : upstreamMessage;
      lastCode = response.status === 429 ? "GEMINI_QUOTA_OR_RATE_LIMIT"
        : response.status === 403 ? "GEMINI_TTS_ACCESS_DENIED"
        : [401].includes(response.status) ? "GEMINI_AUTH_OR_PERMISSION"
        : response.status === 404 ? "GEMINI_MODEL_OR_ENDPOINT_NOT_FOUND"
        : response.status >= 500 ? "GEMINI_UPSTREAM_ERROR" : "GEMINI_REQUEST_FAILED";
      console.error("[tts] API rejected request", {
        requestId, keySlot: index, httpStatus: response.status,
        message: String(upstreamMessage).slice(0, 350), model: MODEL, language, voice
      });
      const retryable = [401, 403, 429, 500, 502, 503, 504].includes(response.status);
      if (index < apiKeys.length - 1 && retryable) continue;
      return sendError(res, lastStatus, lastMessage, lastCode, requestId);
    }

    const audioPart = data?.candidates?.[0]?.content?.parts?.find(part =>
      typeof part?.inlineData?.data === "string" && part.inlineData.data.length > 0
    );
    if (!audioPart) {
      console.error("[tts] No audio payload", {
        requestId, model: MODEL, finishReason: data?.candidates?.[0]?.finishReason || null
      });
      return sendError(res, 502, "Gemini ले audio फर्काएन। छोटो script राखेर फेरि प्रयास गर्नुहोस्।", "GEMINI_NO_AUDIO", requestId);
    }

    const audioBytes = Buffer.from(audioPart.inlineData.data, "base64");
    const isWav = audioBytes.length >= 46 &&
      audioBytes.toString("ascii", 0, 4) === "RIFF" &&
      audioBytes.toString("ascii", 8, 12) === "WAVE";
    if (!isWav) {
      console.error("[tts] Unexpected audio format", {
        requestId, model: MODEL, mimeType: audioPart.inlineData.mimeType || null,
        bytes: audioBytes.length
      });
      return sendError(res, 502, "Gemini बाट WAV audio आएन। फेरि प्रयास गर्नुहोस्।", "GEMINI_AUDIO_FORMAT_UNSUPPORTED", requestId);
    }

    const declaredSize = audioBytes.readUInt32LE(4) + 8;
    if (declaredSize < 46 || declaredSize > audioBytes.length) {
      return sendError(res, 502, "Gemini बाट आएको WAV audio अपूर्ण छ। फेरि Generate गर्नुहोस्।", "GEMINI_AUDIO_INCOMPLETE", requestId);
    }
    const wav = audioBytes.subarray(0, declaredSize);
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Length", String(wav.length));
    res.setHeader("Content-Disposition", 'attachment; filename="news-ai-voice.wav"');
    console.info("[tts] Generated audio", { requestId, model: MODEL, bytes: wav.length, language, voice });
    return res.status(200).send(wav);
  }

  console.error("[tts] All configured API keys failed", { requestId, model: MODEL, lastStatus, lastCode });
  return sendError(res, lastStatus, lastMessage, lastCode, requestId);
}
