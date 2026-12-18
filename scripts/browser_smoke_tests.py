#!/usr/bin/env python3
"""Desktop + mobile-emulated browser smoke tests for the portfolio tools.

AI endpoints are stubbed with a short WAV fixture so browser playback and local
MediaRecorder/export can be tested without spending Gemini/Veo quota.
"""
from __future__ import annotations
import io, math, re, struct, threading, wave, zlib
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
def png_fixture(width=16, height=16):
    """Build a valid RGB PNG without Pillow or external assets."""
    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xffffffff)
    raw = b"".join(b"\x00" + bytes((220, 40, 55)) * width for _ in range(height))
    return (b"\x89PNG\r\n\x1a\n" +
            chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) +
            chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))

PIXEL = png_fixture()

def wav_fixture(seconds=0.65, rate=24000):
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        frames = bytearray()
        for i in range(int(seconds * rate)):
            value = int(5000 * math.sin(2 * math.pi * 440 * i / rate))
            frames.extend(struct.pack("<h", value))
        w.writeframes(frames)
    return out.getvalue()

class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def log_message(self, *_args):
        pass

def assert_no_horizontal_overflow(page, label):
    metrics = page.evaluate("""() => ({
      width: document.documentElement.clientWidth,
      documentScroll: document.documentElement.scrollWidth,
      bodyScroll: document.body.scrollWidth
    })""")
    if metrics["documentScroll"] > metrics["width"] + 2:
        offenders = page.evaluate("""() => [...document.querySelectorAll('body *')].map(el => {
          const r=el.getBoundingClientRect(), cs=getComputedStyle(el);
          return {tag:el.tagName, id:el.id, cls:String(el.className||'').slice(0,100),
            left:Math.round(r.left), right:Math.round(r.right), width:Math.round(r.width),
            position:cs.position, overflowX:cs.overflowX};
        }).filter(x => x.right > innerWidth + 2 || x.left < -2)
          .sort((a,b) => b.right-a.right).slice(0,20)""")
        raise AssertionError(f"{label}: horizontal overflow {metrics}; offending elements: {offenders}")


def open_studio_editor(page):
    """The Studio intentionally opens in its template gallery, not the editor."""
    home = page.locator("#snapTemplateHome")
    if home.is_visible():
        category = page.locator("#snapTemplateCategories [data-snap-cat]").first
        expect(category).to_be_visible(timeout=5000)
        category.click()
        template = page.locator("#snapTemplateGrid [data-snap-pick]").first
        expect(template).to_be_visible(timeout=5000)
        template.click()
    expect(page.locator("#topUpload")).to_be_visible(timeout=5000)

def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True); thread.start()
    base = f"http://127.0.0.1:{server.server_port}"
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        desktop = browser.new_context(viewport={"width":1440,"height":900}, accept_downloads=True, service_workers="block")
        mobile = browser.new_context(viewport={"width":390,"height":844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True, service_workers="block")
        all_routes = sorted(
            "/" + item.relative_to(ROOT).as_posix()
            for item in ROOT.rglob("*.html")
            if not (item.name.startswith("google") and "google-site-verification:" in item.read_text(encoding="utf-8", errors="replace"))
        )
        layout_routes = {"/", "/creator-tools.html", "/24-hour-studio.html", "/news-thumbnail-maker.html", "/background-remover.html", "/media-library.html", "/studio.html", "/news-management.html"}
        for context, label in [(desktop,"desktop"),(mobile,"mobile-emulated")]:
            page = context.new_page()
            page.on("pageerror", lambda err, current=page: errors.append(current.url + " :: " + str(err)))
            page.on("console", lambda msg, current=page: errors.append(current.url + " :: console error: " + msg.text) if msg.type == "error" else None)
            for path in all_routes:
                response = page.goto(base + path, wait_until="domcontentloaded")
                assert response and response.status == 200, f"{label} {path}: HTTP {response.status if response else 'none'}"
                page.wait_for_timeout(75)
                if path in layout_routes:
                    assert_no_horizontal_overflow(page, f"{label} {path}")
            page.close()

        # Photo Studio: image upload, canvas rendering and PNG download.
        page = desktop.new_page()
        page.goto(base + "/news-thumbnail-maker.html", wait_until="domcontentloaded")
        page.wait_for_timeout(150)
        if errors:
            raise AssertionError("Photo Studio initialization errors: " + " | ".join(errors))
        assert page.locator("#youtubeGenerator, #ytgCanvas, #ytgPhoto").count() == 0, "YouTube thumbnail tools must be absent"
        open_studio_editor(page)
        page.locator('#newCanvaRail [data-tool="uploads"]').click()
        upload_input = page.locator("#toolMediaFile")
        expect(upload_input).to_be_attached(timeout=5000)
        upload_input.set_input_files({"name":"fixture.png","mimeType":"image/png","buffer":PIXEL})
        page.wait_for_timeout(750)
        expect(page.locator("#toolUploadStatus")).to_contain_text("फोटो तयार भयो", timeout=5000)
        expect(page.locator("#photoStatus")).to_contain_text("फोटो तयार भयो", timeout=5000)
        assert page.locator("#postCanvas").evaluate("(c) => c.width > 0 && c.height > 0")
        canvas = page.locator("#postCanvas")
        canvas.scroll_into_view_if_needed()
        box = canvas.bounding_box()
        assert box, "Photo Studio canvas has no visible bounds"
        start_x, start_y = box["x"] + box["width"] * .35, box["y"] + box["height"] * .35
        page.mouse.move(start_x, start_y)
        page.mouse.down()
        assert canvas.evaluate("(c) => c.classList.contains('dragging')"), "photo drag did not activate"
        page.mouse.move(box["x"] + box["width"] * .55, box["y"] + box["height"] * .50, steps=4)
        page.mouse.up()
        assert not canvas.evaluate("(c) => c.classList.contains('dragging')"), "photo drag did not finish cleanly"
        with page.expect_download(timeout=10000):
            page.locator("#downloadPreview").click()
        page.close()

        # Background Remover: upload, model adapter, transparent PNG result and download gate.
        page = desktop.new_page()
        page.route(re.compile(r"^https://esm[.]sh/@imgly/background-removal@1[.]7[.]0[?]bundle$"),
                   lambda route: route.fulfill(status=200, content_type="text/javascript", headers={"Access-Control-Allow-Origin":"*"},
                     body="export default async function removeBackground(file){return new Blob([file],{type:'image/png'});}"))
        page.goto(base + "/background-remover.html", wait_until="domcontentloaded")
        page.locator("#photoInput").set_input_files({"name":"fixture.png","mimeType":"image/png","buffer":PIXEL})
        expect(page.locator("#removeBtn")).to_be_enabled(timeout=5000)
        expect(page.locator("#previewImage")).to_be_visible(timeout=5000)
        page.locator("#removeBtn").click()
        expect(page.locator("#status")).to_contain_text("Background removed", timeout=5000)
        expect(page.locator("#downloadBtn")).to_be_enabled()
        page.close()

        # AI Voice Studio: verify generated WAV playback/download and confirm retired video/news voice tools are absent.
        page = desktop.new_page()
        page.route("**/api/tts", lambda route: route.fulfill(status=200, content_type="audio/wav", body=wav_fixture()))
        page.goto(base + "/creator-tools.html#audio-generator", wait_until="domcontentloaded")
        expect(page.get_by_role("heading", name="AI Voice Studio")).to_be_visible()
        for retired in ["#makeVideo", "#generateAiVideo", "#cinematicEditor", "#newsVoiceText", "#newsGenerateAudio"]:
            assert page.locator(retired).count() == 0, f"retired control still exists: {retired}"
        page.locator("#voiceText").fill("यो स्वचालित परीक्षणका लागि छोटो आवाज हो।")
        page.locator("#generateVoice").click()
        expect(page.locator("#downloadVoice")).to_be_visible(timeout=10000)
        expect(page.locator("#playVoice")).to_be_enabled()
        page.locator("#playVoice").click()
        page.wait_for_function("() => { const a=document.querySelector('#generatedAudio'); return a && !a.paused && a.currentTime > 0 }", timeout=5000)
        with page.expect_download(timeout=10000):
            page.locator("#downloadVoice").click()
        page.close()

        # Newsroom Assistant: retired standalone newsroom utilities are fully absent.
        page = desktop.new_page()
        page.goto(base + "/24-hour-studio.html", wait_until="domcontentloaded")
        expect(page.locator("#assistant")).to_be_visible()
        for retired in ["#photo", "#voice-studio", "#video", "#subtitles", "#research", "#photoFile", "#researchQuery"]:
            assert page.locator(retired).count() == 0, f"retired newsroom tool still exists: {retired}"
        page.close()

        # Mobile Photo Studio: image upload and touch-capable canvas presence.
        page = mobile.new_page()
        page.goto(base + "/news-thumbnail-maker.html", wait_until="domcontentloaded")
        open_studio_editor(page)
        with page.expect_file_chooser() as chooser_info:
            page.locator("#topUpload").click()
        chooser_info.value.set_files({"name":"fixture.png","mimeType":"image/png","buffer":PIXEL})
        expect(page.locator("#photoStatus")).to_contain_text("फोटो तयार भयो", timeout=5000)
        assert page.locator("#postCanvas").is_visible()
        assert_no_horizontal_overflow(page, "mobile Photo Studio")
        page.locator("#postCanvas").scroll_into_view_if_needed()
        mobile_box = page.locator("#postCanvas").bounding_box()
        assert mobile_box, "mobile Photo Studio canvas has no visible bounds"
        touch = mobile.new_cdp_session(page)
        start_x = mobile_box["x"] + mobile_box["width"] * .4
        start_y = mobile_box["y"] + mobile_box["height"] * .4
        end_x = mobile_box["x"] + mobile_box["width"] * .6
        end_y = mobile_box["y"] + mobile_box["height"] * .55
        touch.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":start_x,"y":start_y,"id":1}]})
        assert page.locator("#postCanvas").evaluate("c => c.classList.contains('dragging')"), "mobile photo touch-drag did not activate"
        touch.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":end_x,"y":end_y,"id":1}]})
        touch.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})
        assert not page.locator("#postCanvas").evaluate("c => c.classList.contains('dragging')"), "mobile photo touch-drag did not finish"
        touch.detach()
        page.close()

        browser.close()
    server.shutdown()
    assert not errors, "Browser JavaScript errors: " + " | ".join(errors)
    print("Browser smoke tests passed: desktop + mobile emulation, all HTML page routes, key-page responsive layout, Photo Studio upload/PNG export, background-remover upload, mocked model and PNG result, AI Voice Studio WAV playback/download, and retired tool removal.")
    print("Note: real Gemini/Veo quota, external background-removal model, physical devices and hardware-specific media playback require separate live-device checks.")

if __name__ == "__main__":
    main()
