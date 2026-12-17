import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function loadHandler(path) {
  const source = await readFile(new URL("../" + path, import.meta.url), "utf8");
  const encoded = Buffer.from(source).toString("base64");
  return (await import("data:text/javascript;base64," + encoded)).default;
}

function mockResponse() {
  return {
    code: 200, headers: {}, body: null, jsonBody: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.code = code; return this; },
    json(value) { this.jsonBody = value; return this; },
    send(value) { this.body = Buffer.isBuffer(value) ? value : Buffer.from(value); return this; },
    end() { return this; }
  };
}

const originalFetch = globalThis.fetch;
const originalKey = process.env.GEMINI_API_KEY;
process.env.GEMINI_API_KEY = "test-only-key";

try {
  // TTS: verify the current Gemini generateContent request shape and WAV output.
  const tts = await loadHandler("api/tts.js");
  let ttsRequest;
  const pcm = Buffer.alloc(4800);
  globalThis.fetch = async (url, options) => {
    ttsRequest = { url: String(url), options };
    return {
      ok: true, status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{
          inlineData: { mimeType: "audio/pcm;rate=24000", data: pcm.toString("base64") }
        }] } }]
      })
    };
  };
  const ttsRes = mockResponse();
  await tts({ method: "POST", headers: { origin: "https://subas-ghimire.vercel.app" },
    body: { text: "नेपालको समाचार", language: "ne", voiceName: "Kore", emotion: "neutral" } }, ttsRes);
  assert.equal(ttsRes.code, 200, "TTS handler should return 200");
  assert.equal(ttsRes.headers["content-type"], "audio/wav");
  assert.equal(ttsRes.body.toString("ascii", 0, 4), "RIFF", "TTS output must be a WAV file");
  assert.equal(ttsRes.body.toString("ascii", 8, 12), "WAVE");
  assert.equal(ttsRequest.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent");
  const ttsPayload = JSON.parse(ttsRequest.options.body);
  assert.deepEqual(ttsPayload.generationConfig.responseModalities, ["AUDIO"]);
  assert.equal(ttsPayload.generationConfig.speechConfig.voiceConfig.voice, "Kore");
  assert.equal(ttsPayload.contents[0].parts[0].text, "नेपालको समाचार",
    "TTS must send only the exact user-provided script as spoken text");
  assert.ok(ttsPayload.contents[0].parts[0].speechMetadata.style.includes("Nepali (Nepal)"));
  assert.ok(!ttsPayload.contents[0].parts[0].text.includes("Read the following"));
  
  // Free TTS fallback: verify no-key Google Translate RPC and MP3 response.
  const freeTts = await loadHandler("api/tts-free.js");
  const freeMp3 = Buffer.alloc(512, 0x55);
  let freeTtsRequest;
  globalThis.fetch = async (url, options) => {
    freeTtsRequest = { url: String(url), options };
    const responsePayload = JSON.stringify([["wrb.fr", "jQ1olc", JSON.stringify([freeMp3.toString("base64")]), null, null, null, "generic"]]);
    return { ok: true, status: 200, text: async () => ")]}'\\n\\n" + responsePayload };
  };
  const freeTtsRes = mockResponse();
  await freeTts({ method: "POST", headers: { origin: "https://subas-ghimire.vercel.app" },
    body: { text: "नेपालको समाचार", language: "ne" } }, freeTtsRes);
  assert.equal(freeTtsRes.code, 200, "free TTS should return 200");
  assert.equal(freeTtsRes.headers["content-type"], "audio/mpeg");
  assert.deepEqual(freeTtsRes.body, freeMp3, "free TTS should return concatenated MP3 bytes");
  assert.equal(freeTtsRequest.url, "https://translate.google.com/_/TranslateWebserverUi/data/batchexecute");
  const freeRpc = JSON.parse(decodeURIComponent(freeTtsRequest.options.body.slice(6, -1)));
  assert.equal(freeRpc[0][0][0][0], "jQ1olc");
  assert.equal(JSON.parse(freeRpc[0][0][0][1])[1], "ne");

  // Video: verify retired Veo models are not called and status/download work.
  const video = await loadHandler("api/video.js");
  let videoRequest;
  globalThis.fetch = async (url, options) => {
    videoRequest = { url: String(url), options };
    if (options.method === "POST") {
      return { ok: true, status: 200, json: async () => ({ id: "v1_test-video-123", status: "in_progress" }) };
    }
    return {
      ok: true, status: 200,
      json: async () => ({
        status: "completed",
        steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: Buffer.alloc(2048, 7).toString("base64") }] }]
      })
    };
  };
  const startRes = mockResponse();
  await video({ method: "POST", headers: { origin: "https://subas-ghimire.vercel.app" },
    body: { prompt: "Cinematic Nepal landscape", aspectRatio: "9:16", resolution: "720p" } }, startRes);
  assert.equal(startRes.code, 200);
  assert.equal(startRes.jsonBody.operation, "v1_test-video-123");
  assert.equal(videoRequest.url, "https://generativelanguage.googleapis.com/v1beta/interactions");
  const videoPayload = JSON.parse(videoRequest.options.body);
  assert.equal(videoPayload.model, "gemini-omni-1.2-flash");
  assert.equal(videoPayload.generation_config.video_config.task, "text_to_video");
  assert.equal(videoPayload.response_format.duration, "8s");
  assert.equal(videoPayload.response_format.aspect_ratio, "9:16");

  const statusRes = mockResponse();
  await video({ method: "GET", headers: { origin: "https://subas-ghimire.vercel.app" },
    query: { operation: "v1_test-video-123" } }, statusRes);
  assert.deepEqual(statusRes.jsonBody, { done: true, ready: true });

  const downloadRes = mockResponse();
  await video({ method: "GET", headers: { origin: "https://subas-ghimire.vercel.app" },
    query: { operation: "v1_test-video-123", download: "1" } }, downloadRes);
  assert.equal(downloadRes.code, 200);
  assert.equal(downloadRes.headers["content-type"], "video/mp4");
  assert.equal(downloadRes.body.length, 2048);

  // News article reader: metadata and lead paragraphs must be extracted from HTML.
  const news = await loadHandler("api/news.js");
  globalThis.fetch = async () => ({
    ok: true, status: 200, url: "https://www.ekantipur.com/news/123",
    headers: { get: () => "text/html" },
    text: async () => '<html><head><title>Fallback title</title><meta property="og:title" content="Verified headline"><meta property="og:description" content="Verified article summary"></head><body><p>This is a sufficiently long opening paragraph from the publisher article.</p></body></html>'
  });
  const newsRes = mockResponse();
  await news({ method: "GET", query: { url: "https://www.ekantipur.com/news/123" }, headers: {} }, newsRes);
  assert.equal(newsRes.code, 200);
  assert.equal(newsRes.jsonBody.title, "Verified headline", "news metadata title should be parsed");
  assert.equal(newsRes.jsonBody.excerpt, "Verified article summary", "news metadata description should be parsed");

  // Transcription: current Flash model accepts inline audio and returns the transcript.
  const transcribe = await loadHandler("api/transcribe.js");
  let transcriptionUrl = "";
  globalThis.fetch = async (url) => {
    transcriptionUrl = String(url);
    return { ok: true, status: 200, json: async () => ({
      candidates: [{ content: { parts: [{ text: "यो परीक्षणको transcript हो।" }] } }]
    }) };
  };
  const transcribeRes = mockResponse();
  await transcribe({ method: "POST", headers: {}, body: { audioBase64: "AAECAw==", mimeType: "audio/webm" } }, transcribeRes);
  assert.equal(transcribeRes.code, 200);
  assert.equal(transcribeRes.jsonBody.transcript, "यो परीक्षणको transcript हो।");
  assert.ok(transcriptionUrl.includes('gemini-3.8-flash:generateContent'));

  // News scene search: retry a throttled primary key using the configured backup.
  const newsImages = await loadHandler("api/news-images.js");
  const scenePayload = JSON.stringify({ scenes: [
    { caption: "काठमाडौँ", searchQuery: "Kathmandu Nepal city" },
    { caption: "सिंहदरबार", searchQuery: "Singha Durbar Kathmandu" }
  ] });
  const seenKeys = [];
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    if (target.includes("generativelanguage.googleapis.com")) {
      seenKeys.push(options.headers?.["x-goog-api-key"]);
      if (options.headers?.["x-goog-api-key"] === "test-only-key") {
        return { ok: false, status: 429, json: async () => ({ error: { message: "quota exceeded" } }) };
      }
      return { ok: true, status: 200, json: async () => ({
        candidates: [{ content: { parts: [{ text: scenePayload }] } }]
      }) };
    }
    return { ok: true, status: 200, json: async () => ({
      query: { pages: [{ title: "File:Kathmandu.jpg", imageinfo: [{
        thumburl: "https://upload.wikimedia.org/example.jpg",
        url: "https://upload.wikimedia.org/example.jpg",
        extmetadata: { Artist: { value: "Photographer" }, LicenseShortName: { value: "CC BY-SA" } }
      }] }] }
    }) };
  };
  process.env.GEMINI_API_KEY_BACKUP = "test-backup-key";
  const imagesRes = mockResponse();
  await newsImages({ method: "POST", headers: { origin: "https://subas-ghimire.vercel.app" },
    body: { text: "काठमाडौँ र सिंहदरबारबारे समाचार।" } }, imagesRes);
  assert.equal(imagesRes.code, 200);
  assert.equal(imagesRes.jsonBody.scenes.length, 2);
  assert.deepEqual(seenKeys, ["test-only-key", "test-backup-key"]);

  const chatSource = await readFile(new URL("../api/chat.js", import.meta.url), "utf8");
  assert.ok(chatSource.includes('const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];'),
    "chat fallback list should use current supported Gemini models");

  console.log("API contract tests passed: Gemini 3.8 TTS request/WAV output; Gemini Omni 1.2 video start/status/MP4 download; news article metadata parsing, transcription, news image key fallback and current chat model fallback.");
} finally {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalKey;
}
