"""Auto Video Editor API — Flask + MoviePy, deployed as a separate Render service."""
import os, uuid, threading
from pathlib import Path
from werkzeug.utils import secure_filename
from flask import Flask, request, send_from_directory, jsonify
from flask_cors import CORS
import numpy as np
from moviepy.editor import (VideoFileClip, AudioFileClip, TextClip, CompositeVideoClip,
    CompositeAudioClip, concatenate_videoclips, afx, vfx)

ROOT = Path(__file__).resolve().parent
UPLOAD_DIR = ROOT / "uploads"
OUTPUT_DIR = ROOT / "outputs"
UPLOAD_DIR.mkdir(exist_ok=True)
OUTPUT_DIR.mkdir(exist_ok=True)
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 500 * 1024 * 1024
CORS(app, resources={r"/*": {"origins": [
    "https://subas-ghimire.vercel.app", "https://subas-ghimire.com.np",
    "https://www.subas-ghimire.com.np"
]}})
JOBS = {}
LOCK = threading.Lock()
SIZES = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080)}
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".webm", ".mkv"}
AUDIO_EXT = {".mp3", ".wav", ".m4a", ".aac", ".ogg"}

def remove_silence(clip, threshold=0.02, min_keep=0.4, pad=0.1):
    if clip.audio is None:
        return clip
    fps, step = 11025, 0.15
    sound = clip.audio.to_soundarray(fps=fps)
    if sound.ndim > 1:
        sound = sound.mean(axis=1)
    width = max(1, int(fps * step))
    levels = [float(np.sqrt(np.mean(sound[i:i+width] ** 2)))
              for i in range(0, len(sound), width) if len(sound[i:i+width])]
    spans, start = [], None
    for i, level in enumerate(levels):
        t = i * step
        if level > threshold and start is None:
            start = t
        elif level <= threshold and start is not None:
            spans.append((start, t)); start = None
    if start is not None:
        spans.append((start, clip.duration))
    spans = [(max(0, a-pad), min(clip.duration, b+pad))
             for a, b in spans if b-a >= min_keep]
    return concatenate_videoclips([clip.subclip(a, b) for a, b in spans]) if spans else clip

def fit(clip, size):
    w, h = size
    clip = clip.resize(height=h) if clip.w / clip.h < w / h else clip.resize(width=w)
    return clip.crop(x_center=clip.w/2, y_center=clip.h/2, width=w, height=h)

def render_job(job_id, paths, options, music_path):
    clips, final, music = [], None, None
    try:
        size = SIZES[options["ratio"]]
        for path in paths:
            clip = VideoFileClip(path)
            if options["silence"]:
                clip = remove_silence(clip)
            clip = fit(clip, size)
            if options["fade"]:
                clip = clip.fx(vfx.fadein, 0.35).fx(vfx.fadeout, 0.35)
            clips.append(clip)
        final = concatenate_videoclips(clips, method="compose")
        if options["title"]:
            try:
                title = (TextClip(options["title"], fontsize=int(size[1]*0.065),
                    color="white", stroke_color="black", stroke_width=2,
                    method="caption", size=(int(size[0]*0.84), None))
                    .set_position(("center", 0.78), relative=True)
                    .set_duration(min(5, final.duration)).crossfadein(0.35))
                final = CompositeVideoClip([final, title])
            except Exception as exc:
                print("Title rendering skipped:", str(exc)[:300])
        if music_path:
            music = AudioFileClip(music_path).fx(afx.volumex, 0.22)
            music = afx.audio_loop(music, duration=final.duration) if music.duration < final.duration else music.subclip(0, final.duration)
            final = final.set_audio(CompositeAudioClip([final.audio, music]) if final.audio else music)
        output = f"{job_id}.mp4"
        final.write_videofile(str(OUTPUT_DIR/output), codec="libx264",
            audio_codec="aac", fps=30, preset="ultrafast", threads=2, logger=None)
        with LOCK:
            JOBS[job_id] = {"status": "done", "file": output}
    except Exception as exc:
        with LOCK:
            JOBS[job_id] = {"status": "error", "error": str(exc)[:500]}
    finally:
        for item in clips:
            try: item.close()
            except Exception: pass
        for item in (final, music):
            try:
                if item: item.close()
            except Exception: pass
        for path in paths + ([music_path] if music_path else []):
            try: os.remove(path)
            except OSError: pass

@app.get("/")
def index():
    return jsonify({"service": "Subas Auto Video Editor", "status": "online",
        "endpoints": ["/healthz", "POST /edit", "GET /status/<job>", "GET /download/<file>"]})

@app.get("/healthz")
def health():
    return jsonify({"ok": True, "service": "auto-video-editor"})

@app.post("/edit")
def edit():
    videos = [f for f in request.files.getlist("videos") if f and f.filename]
    if not videos:
        return jsonify(error="Upload at least one video file."), 400
    if len(videos) > 8:
        return jsonify(error="Maximum 8 video files per job."), 400
    paths, music_path = [], None
    job = uuid.uuid4().hex[:12]
    try:
        for i, file in enumerate(videos):
            name = secure_filename(file.filename)
            if Path(name).suffix.lower() not in VIDEO_EXT:
                raise ValueError(f"Unsupported video file: {name}")
            path = UPLOAD_DIR / f"{job}_{i}_{name}"
            file.save(path); paths.append(str(path))
        music = request.files.get("music")
        if music and music.filename:
            name = secure_filename(music.filename)
            if Path(name).suffix.lower() not in AUDIO_EXT:
                raise ValueError("Unsupported background audio format.")
            music_path = str(UPLOAD_DIR / f"{job}_music_{name}")
            music.save(music_path)
        ratio = request.form.get("ratio", "16:9")
        if ratio not in SIZES:
            raise ValueError("Aspect ratio must be 16:9, 9:16, or 1:1.")
        options = {"title": request.form.get("title", "").strip()[:120],
            "ratio": ratio, "silence": request.form.get("silence") == "on",
            "fade": request.form.get("fade") == "on"}
        with LOCK:
            JOBS[job] = {"status": "processing"}
        threading.Thread(target=render_job, args=(job, paths, options, music_path), daemon=True).start()
        return jsonify(job=job, status="processing"), 202
    except ValueError as exc:
        for path in paths + ([music_path] if music_path else []):
            try: os.remove(path)
            except OSError: pass
        return jsonify(error=str(exc)), 400
    except Exception:
        for path in paths + ([music_path] if music_path else []):
            try: os.remove(path)
            except OSError: pass
        app.logger.exception("Upload failed")
        return jsonify(error="Upload failed. Please retry with a smaller supported file."), 500

@app.get("/status/<job>")
def status(job):
    with LOCK:
        result = JOBS.get(job)
    return (jsonify(result), 200) if result else (jsonify(status="not_found"), 404)

@app.get("/download/<path:name>")
def download(name):
    if not name.endswith(".mp4") or Path(name).name != name:
        return jsonify(error="Invalid output filename."), 400
    if not (OUTPUT_DIR / name).is_file():
        return jsonify(error="Video not found. It may have expired after a service restart."), 404
    return send_from_directory(OUTPUT_DIR, name, as_attachment=True, download_name="edited-video.mp4")

@app.errorhandler(413)
def too_large(_):
    return jsonify(error="Upload exceeds the 500 MB limit."), 413

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "5000")))
