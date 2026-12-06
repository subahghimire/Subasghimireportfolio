import asyncio
import json
import re
from http.server import BaseHTTPRequestHandler

import edge_tts

ALLOWED_ORIGINS = {
    "https://subas-ghimire.vercel.app",
    "https://subas-ghimire.com.np",
    "https://www.subas-ghimire.com.np",
}
VOICES = {
    "ne": {"male": "ne-NP-SagarNeural", "female": "ne-NP-HemkalaNeural"},
    "hi": {"male": "hi-IN-MadhurNeural", "female": "hi-IN-SwaraNeural"},
    "en": {"male": "en-US-GuyNeural", "female": "en-US-JennyNeural"},
}

def split_text(text, limit=2200):
    sentences = re.split(r"(?<=[.!?।])\s+|\n+", text)
    chunks, current = [], ""
    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue
        while len(sentence) > limit:
            if current:
                chunks.append(current)
                current = ""
            chunks.append(sentence[:limit])
            sentence = sentence[limit:]
        candidate = (current + " " + sentence).strip()
        if len(candidate) > limit and current:
            chunks.append(current)
            current = sentence
        else:
            current = candidate
    if current:
        chunks.append(current)
    return chunks

async def render_mp3(text, voice):
    output = bytearray()
    for part in split_text(text):
        communicate = edge_tts.Communicate(part, voice)
        async for item in communicate.stream():
            if item.get("type") == "audio":
                output.extend(item.get("data", b""))
    return bytes(output)

class handler(BaseHTTPRequestHandler):
    def _cors(self):
        origin = self.headers.get("Origin", "")
        allowed = origin in ALLOWED_ORIGINS
        if origin:
            try:
                host = origin.split("://", 1)[-1].split("/", 1)[0].split(":", 1)[0]
                if host.endswith(".vercel.app") and host.startswith("subas-ghimire-"):
                    allowed = True
            except Exception:
                pass
        if allowed:
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 100000:
                raise ValueError("Request खाली छ वा धेरै ठूलो छ।")
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            text = body.get("text", "").strip() if isinstance(body, dict) else ""
            language = body.get("language", "ne") if isinstance(body, dict) else "ne"
            if not text:
                raise ValueError("कृपया पढाउनुपर्ने text लेख्नुहोस्।")
            if len(text) > 8000:
                raise ValueError("एक पटकमा ८,००० characters सम्मको text मात्र राख्नुहोस्।")
            if language not in VOICES:
                raise ValueError("नेपाली, हिन्दी वा English भाषा छान्नुहोस्।")
            requested_voice = body.get("voiceName", "Charon") if isinstance(body, dict) else "Charon"
            gender = "female" if requested_voice in ("Kore", "Aoede", "Zephyr") else "male"
            audio = asyncio.run(render_mp3(text, VOICES[language][gender]))
            if not audio:
                raise RuntimeError("TTS सेवाले audio फर्काएन।")
            self.send_response(200)
            self._cors()
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Disposition", 'attachment; filename="subas-voice.mp3"')
            self.send_header("Content-Length", str(len(audio)))
            self.end_headers()
            self.wfile.write(audio)
        except ValueError as exc:
            self.send_response(400)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._cors()
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(exc)}, ensure_ascii=False).encode("utf-8"))
        except Exception as exc:
            # Avoid returning upstream internals or secrets to the browser.
            self.send_response(502)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._cors()
            self.end_headers()
            self.wfile.write(json.dumps({
                "error": "निःशुल्क TTS सेवा अहिले उपलब्ध छैन। केहीबेरपछि फेरि प्रयास गर्नुहोस्।"
            }, ensure_ascii=False).encode("utf-8"))

    def log_message(self, format, *args):
        return
