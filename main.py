from pathlib import Path
from uuid import uuid4
import subprocess, json, shutil, re

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent
UPLOADS = ROOT / "uploads"
OUTPUTS = ROOT / "outputs"
STATIC = ROOT / "app" / "static"
for folder in (UPLOADS, OUTPUTS):
    folder.mkdir(exist_ok=True)

app = FastAPI(title="SUBAS AI STUDIO")
app.mount("/static", StaticFiles(directory=STATIC), name="static")

ALLOWED = {".mp4", ".mov", ".m4v", ".mkv", ".webm"}
MAX_BYTES = 1_000_000_000  # 1 GB MVP limit

def require_tool(name: str):
    if not shutil.which(name):
        raise HTTPException(500, f"{name} भेटिएन। README मा भएको FFmpeg स्थापना प्रक्रिया पूरा गर्नुहोस्।")

def probe_duration(path: Path) -> float:
    require_tool("ffprobe")
    cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration",
           "-of", "default=noprint_wrappers=1:nokey=1", str(path)]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if p.returncode != 0:
        raise HTTPException(400, "यो भिडियो पढ्न सकिएन। अर्को MP4 फाइल प्रयास गर्नुहोस्।")
    try:
        return float(p.stdout.strip())
    except ValueError:
        raise HTTPException(400, "भिडियोको अवधि पत्ता लगाउन सकिएन।")

@app.get("/", response_class=HTMLResponse)
def home():
    return (STATIC / "index.html").read_text(encoding="utf-8")

@app.get("/api/health")
def health():
    return {"ok": True, "ffmpeg": bool(shutil.which("ffmpeg")), "ffprobe": bool(shutil.which("ffprobe"))}

@app.post("/api/process")
async def process_video(
    video: UploadFile = File(...),
    clips: int = Form(3),
    clip_seconds: int = Form(30),
    aspect: str = Form("9:16"),
):
    require_tool("ffmpeg")
    ext = Path(video.filename or "").suffix.lower()
    if ext not in ALLOWED:
        raise HTTPException(400, "MP4, MOV, M4V, MKV वा WEBM भिडियो मात्र अपलोड गर्नुहोस्।")
    if clips < 1 or clips > 5:
        raise HTTPException(400, "क्लिप संख्या १ देखि ५ सम्म हुनुपर्छ।")
    if clip_seconds < 5 or clip_seconds > 180:
        raise HTTPException(400, "क्लिप अवधि ५ देखि १८० सेकेन्डसम्म राख्नुहोस्।")
    if aspect not in {"9:16", "16:9", "1:1"}:
        raise HTTPException(400, "अमान्य भिडियो अनुपात।")

    job_id = uuid4().hex[:12]
    source = UPLOADS / f"{job_id}{ext}"
    out_dir = OUTPUTS / job_id
    out_dir.mkdir(parents=True, exist_ok=True)

    size = 0
    try:
        with source.open("wb") as f:
            while chunk := await video.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_BYTES:
                    raise HTTPException(413, "फाइल १ GB भन्दा ठूलो भयो।")
                f.write(chunk)
    except Exception:
        source.unlink(missing_ok=True)
        shutil.rmtree(out_dir, ignore_errors=True)
        raise

    duration = probe_duration(source)
    if duration < 5:
        raise HTTPException(400, "भिडियो कम्तीमा ५ सेकेन्डको हुनुपर्छ।")

    actual_count = min(clips, max(1, int(duration // 5)))
    segment = min(clip_seconds, max(5, int(duration / actual_count)))
    # MVP: uniformly spaced sample clips. AI highlight ranking will be added in the next phase.
    starts = []
    if duration <= segment:
        starts = [0]
    else:
        usable = duration - segment
        starts = [round(usable * i / max(1, actual_count - 1), 2) for i in range(actual_count)]

    outputs = []
    for i, start in enumerate(starts, 1):
        out = out_dir / f"subas_reel_{i}.mp4"
        if aspect == "9:16":
            vf = "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2"
        elif aspect == "1:1":
            vf = "scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2"
        else:
            vf = "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2"
        cmd = ["ffmpeg", "-y", "-ss", str(start), "-i", str(source), "-t", str(segment),
               "-vf", vf, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
               "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)]
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
        if p.returncode != 0:
            raise HTTPException(500, f"क्लिप {i} बनाउन समस्या भयो: {p.stderr[-500:]}")
        outputs.append({
            "name": out.name,
            "url": f"/api/download/{job_id}/{out.name}",
            "start": start,
            "seconds": segment,
            "title": f"मुख्य क्षण {i} | भिडियोको छोटो क्लिप",
            "hashtags": "#Nepal #Video #Shorts"
        })

    return {
        "job_id": job_id,
        "duration": round(duration, 1),
        "note": "यो प्रारम्भिक संस्करणले भिडियोबाट समान अन्तरमा नमुना क्लिप बनाउँछ; अझै AI ले उत्कृष्ट क्षण आफैँ छान्ने सुविधा जोडिएको छैन।",
        "clips": outputs
    }

@app.get("/api/download/{job_id}/{filename}")
def download_clip(job_id: str, filename: str):
    if not re.fullmatch(r"[a-f0-9]{12}", job_id) or not re.fullmatch(r"subas_reel_[1-5]\.mp4", filename):
        raise HTTPException(404, "फाइल भेटिएन।")
    path = OUTPUTS / job_id / filename
    if not path.is_file():
        raise HTTPException(404, "फाइल भेटिएन।")
    return FileResponse(path, media_type="video/mp4", filename=filename)
