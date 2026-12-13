"""
Auto Video Editor - Flask + MoviePy
Features: silence removal, auto-resize (16:9 / 9:16 / 1:1), fade transitions,
title text, background music, auto-concat of many clips, MP4 export.
Run: python app.py  -> http://localhost:5000
"""
import os, uuid, threading
import numpy as np
from flask import Flask, request, render_template_string, send_from_directory, jsonify
from moviepy.editor import (VideoFileClip, AudioFileClip, TextClip, CompositeVideoClip,
                            CompositeAudioClip, concatenate_videoclips, afx, vfx)

app = Flask(__name__)
UP, OUT = "uploads", "outputs"
os.makedirs(UP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
JOBS = {}  # job_id -> {"status":..., "file":...}

SIZES = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080)}

def remove_silence(clip, thresh=0.02, min_keep=0.4, pad=0.1):
    """Keep only the parts of the clip where audio is louder than thresh."""
    if clip.audio is None:
        return clip
    fps, step = 22050, 0.1
    snd = clip.audio.to_soundarray(fps=fps)
    if snd.ndim > 1:
        snd = snd.mean(axis=1)
    n = int(fps * step)
    rms = [np.sqrt(np.mean(snd[i:i + n] ** 2)) for i in range(0, len(snd), n)]
    segs, start = [], None
    for i, v in enumerate(rms):
        t = i * step
        if v > thresh and start is None:
            start = t
        elif v <= thresh and start is not None:
            segs.append((start, t)); start = None
    if start is not None:
        segs.append((start, clip.duration))
    segs = [(max(0, a - pad), min(clip.duration, b + pad)) for a, b in segs if b - a >= min_keep]
    if not segs:
        return clip
    return concatenate_videoclips([clip.subclip(a, b) for a, b in segs])

def fit(clip, size):
    """Resize + crop to fill target size (like 'scale to fill')."""
    w, h = size
    clip = clip.resize(height=h) if clip.w / clip.h < w / h else clip.resize(width=w)
    return clip.crop(x_center=clip.w / 2, y_center=clip.h / 2, width=w, height=h)

def process(job_id, paths, opts, music_path):
    try:
        size = SIZES.get(opts["ratio"], SIZES["16:9"])
        clips = []
        for p in paths:
            c = VideoFileClip(p)
            if opts["silence"]:
                c = remove_silence(c)
            c = fit(c, size)
            if opts["fade"]:
                c = c.fx(vfx.fadein, 0.5).fx(vfx.fadeout, 0.5)
            clips.append(c)
        final = concatenate_videoclips(clips, method="compose")

        if opts["title"]:
            try:
                txt = (TextClip(opts["title"], fontsize=int(size[1] * 0.07), color="white",
                                stroke_color="black", stroke_width=2, method="caption",
                                size=(int(size[0] * 0.8), None))
                       .set_position(("center", 0.8), relative=True)
                       .set_duration(min(5, final.duration)).crossfadein(0.5))
                final = CompositeVideoClip([final, txt])
            except Exception as e:  # ImageMagick missing
                print("Title skipped:", e)

        if music_path:
            m = AudioFileClip(music_path).fx(afx.volumex, 0.25)
            m = afx.audio_loop(m, duration=final.duration) if m.duration < final.duration else m.subclip(0, final.duration)
            base = final.audio
            final = final.set_audio(CompositeAudioClip([base, m]) if base else m)

        out = os.path.join(OUT, f"{job_id}.mp4")
        final.write_videofile(out, codec="libx264", audio_codec="aac", fps=30,
                              preset="medium", threads=4, logger=None)
        JOBS[job_id] = {"status": "done", "file": f"{job_id}.mp4"}
    except Exception as e:
        JOBS[job_id] = {"status": "error", "error": str(e)}

PAGE = """
<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Auto Video Editor</title>
<style>
body{font-family:system-ui;max-width:560px;margin:30px auto;padding:0 16px}
input,select,button{width:100%;padding:10px;margin:6px 0;font-size:16px;box-sizing:border-box}
button{background:#4f46e5;color:#fff;border:0;border-radius:8px}
label.c{display:flex;gap:8px;align-items:center}label.c input{width:auto}
</style></head><body>
<h2>🎬 Auto Video Editor</h2>
<form id="f">
 <label>Videos (multiple)</label><input type="file" name="videos" accept="video/*" multiple required>
 <label>Background music (optional)</label><input type="file" name="music" accept="audio/*">
 <label>Title text</label><input name="title" placeholder="My Awesome Video">
 <label>Aspect ratio</label>
 <select name="ratio"><option>16:9</option><option>9:16</option><option>1:1</option></select>
 <label class="c"><input type="checkbox" name="silence" checked> Remove silence</label>
 <label class="c"><input type="checkbox" name="fade" checked> Fade transitions</label>
 <button>Edit Automatically</button>
</form>
<p id="s"></p>
<script>
f.onsubmit=async e=>{e.preventDefault();s.textContent="Uploading & processing...";
 const r=await fetch("/edit",{method:"POST",body:new FormData(f)});const {job}=await r.json();
 const t=setInterval(async()=>{const j=await (await fetch("/status/"+job)).json();
  if(j.status=="done"){clearInterval(t);s.innerHTML=`✅ Done! <a href="/download/${j.file}">Download</a><br><video controls width="100%" src="/download/${j.file}"></video>`}
  else if(j.status=="error"){clearInterval(t);s.textContent="❌ "+j.error}},2000)}
</script></body></html>
"""

@app.get("/")
def index():
    return render_template_string(PAGE)

@app.post("/edit")
def edit():
    job = uuid.uuid4().hex[:10]
    paths = []
    for i, f in enumerate(request.files.getlist("videos")):
        p = os.path.join(UP, f"{job}_{i}_{os.path.basename(f.filename)}"); f.save(p); paths.append(p)
    music_path = None
    m = request.files.get("music")
    if m and m.filename:
        music_path = os.path.join(UP, f"{job}_music_{os.path.basename(m.filename)}"); m.save(music_path)
    opts = {"title": request.form.get("title", ""), "ratio": request.form.get("ratio", "16:9"),
            "silence": "silence" in request.form, "fade": "fade" in request.form}
    JOBS[job] = {"status": "processing"}
    threading.Thread(target=process, args=(job, paths, opts, music_path), daemon=True).start()
    return jsonify(job=job)

@app.get("/status/<job>")
def status(job):
    return jsonify(JOBS.get(job, {"status": "error", "error": "unknown job"}))

@app.get("/download/<path:name>")
def download(name):
    return send_from_directory(OUT, name)

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
