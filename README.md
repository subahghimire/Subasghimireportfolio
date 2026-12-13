# Auto Video Editor
pip install -r requirements.txt
python app.py   # open http://localhost:5000

Title text needs ImageMagick installed (apt install imagemagick).
Deploy: gunicorn app:app --timeout 600 (Render / Railway / VPS).

## GitHub upload
git init
git add .
git commit -m "Auto video editor"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/auto-video-editor.git
git push -u origin main
