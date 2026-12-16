#!/usr/bin/env python3
"""Dependency-free static audit for Subas Ghimire's multi-page site."""
from __future__ import annotations
import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
import shutil
import subprocess
import tempfile

SKIP_SCHEMES = {"mailto", "tel", "data", "javascript"}
SPECIAL_ROUTES = {"/members", "/api/chat", "/api/tts", "/api/video", "/api/news-images", "/api/admin", "/api/logout"}

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids, self.duplicates, self.refs, self.images = set(), set(), [], []
        self.title_seen = False
        self.viewport_seen = False
        self.script_blocks = []
        self._script = False
        self._script_src = False
        self._script_type = ""
        self._script_data = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        ident = attrs.get("id")
        if ident:
            if ident in self.ids: self.duplicates.add(ident)
            self.ids.add(ident)
        if tag == "title": self.title_seen = True
        if tag == "meta" and attrs.get("name", "").lower() == "viewport": self.viewport_seen = True
        if tag == "img":
            if "alt" not in attrs: self.images.append(attrs.get("src", "(missing src)"))
        for key in ("href", "src", "poster"):
            if attrs.get(key): self.refs.append((key, attrs[key]))
        if tag == "script":
            self._script = True
            self._script_src = bool(attrs.get("src"))
            self._script_type = attrs.get("type", "").lower()
            self._script_data = []
    def handle_endtag(self, tag):
        if tag == "script" and self._script:
            if not self._script_src and self._script_type not in {"application/ld+json", "application/json", "importmap"}:
                self.script_blocks.append("".join(self._script_data))
            self._script = False
            self._script_data = []
    def handle_data(self, data):
        if self._script: self._script_data.append(data)

def resolve_ref(root: Path, page: Path, ref: str):
    parts = urlsplit(ref)
    if parts.scheme.lower() in SKIP_SCHEMES or parts.netloc: return None, parts.fragment
    path = unquote(parts.path)
    if not path or path == "#": return page, parts.fragment
    if path.startswith("/"):
        target = root / path.lstrip("/")
    else:
        target = page.parent / path
    target = target.resolve()
    try: target.relative_to(root.resolve())
    except ValueError: return target, parts.fragment
    if target.is_dir(): target = target / "index.html"
    return target, parts.fragment

def audit(root: Path):
    errors, warnings = [], []
    root = root.resolve()
    html_files = sorted(root.rglob("*.html"))
    if not html_files: errors.append("No HTML pages found.")
    page_ids = {}
    parsers = {}
    inventory = {p.resolve() for p in root.rglob("*") if p.is_file()}
    for page in html_files:
        parser = PageParser()
        try: parser.feed(page.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"{page.relative_to(root)}: HTML parse error: {exc}")
            continue
        parsers[page.resolve()] = parser
        page_ids[page.resolve()] = parser.ids
        rel = page.relative_to(root)
        if parser.duplicates: errors.append(f"{rel}: duplicate IDs: {', '.join(sorted(parser.duplicates))}")
        # Google Search Console verification files are plain-token documents;
        # adding normal page metadata can invalidate the verification payload.
        verification_document = page.name.startswith("google") and "google-site-verification:" in page.read_text(encoding="utf-8", errors="replace")
        if not verification_document:
            if not parser.title_seen: warnings.append(f"{rel}: missing <title>")
            if not parser.viewport_seen: warnings.append(f"{rel}: missing viewport meta")
        for img in parser.images: warnings.append(f"{rel}: image missing alt: {img}")
        for attr, ref in parser.refs:
            target, fragment = resolve_ref(root, page, ref)
            if target is None: continue
            if str(target).startswith(str(root)) and target not in inventory:
                path = urlsplit(ref).path
                if path in SPECIAL_ROUTES or path.rstrip("/") in SPECIAL_ROUTES: continue
                errors.append(f"{rel}: broken local {attr}={ref!r}")
                continue
            # Anchor checks are performed after every page's IDs are collected.
    # Resolve cross-page anchors after the full ID inventory is available.
    for page, parser in parsers.items():
        rel = page.relative_to(root)
        for _, ref in parser.refs:
            target, fragment = resolve_ref(root, page, ref)
            if target in page_ids and fragment and fragment not in page_ids[target]:
                errors.append(f"{rel}: missing anchor #{fragment} in {target.relative_to(root)}")
    for config in ("vercel.json", "site.webmanifest"):
        p = root / config
        if p.exists():
            try: json.loads(p.read_text(encoding="utf-8"))
            except json.JSONDecodeError as exc: errors.append(f"{config}: invalid JSON ({exc})")
    sitemap = root / "sitemap.xml"
    if sitemap.exists():
        try:
            text = sitemap.read_text(encoding="utf-8")
            for loc in re.findall(r"<loc>(.*?)</loc>", text, flags=re.I|re.S):
                path = urlsplit(loc.strip()).path
                if path in ("/", ""): continue
                local = root / path.lstrip("/")
                if not local.exists(): warnings.append(f"sitemap URL has no local file: {path}")
        except Exception as exc: warnings.append(f"sitemap could not be checked: {exc}")
    sw = root / "service-worker.js"
    if sw.exists():
        text = sw.read_text(encoding="utf-8")
        core = re.search(r"const CORE\s*=\s*\[(.*?)\]", text, re.S)
        if core:
            for item in re.findall(r"['\"]([^'\"]+)['\"]", core.group(1)):
                normalized = item.removeprefix("./")
                if normalized in {"", "."}: normalized = "index.html"
                local = (root / normalized).resolve()
                if local not in inventory: errors.append(f"service-worker CORE missing: {item}")
        cache_name = re.search(r"CACHE_NAME\\s*=\\s*['\\\"]([^'\\\"]+)['\\\"]", text)
        if cache_name and not re.search(r"v\\d+", cache_name.group(1)):
            warnings.append("service-worker cache name has no version suffix")
        if 'if (url.pathname.startsWith("/api/")) return;' not in text:
            errors.append("service-worker must bypass dynamic /api/ responses")
    node = shutil.which("node")
    if node:
        for page, parser in parsers.items():
            for index, script in enumerate(parser.script_blocks, 1):
                if not script.strip(): continue
                try:
                    with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tmp:
                        tmp.write(script); temp_path = tmp.name
                    check = subprocess.run([node, "--check", temp_path], capture_output=True, text=True)
                    if check.returncode:
                        errors.append(f"{page.relative_to(root)} inline script {index}: JS syntax error: {check.stderr.strip()}")
                finally:
                    try: Path(temp_path).unlink(missing_ok=True)
                    except UnboundLocalError: pass
        for api_file in sorted((root / "api").glob("*.js")) if (root / "api").exists() else []:
            try:
                with tempfile.NamedTemporaryFile("w", suffix=".mjs", encoding="utf-8", delete=False) as tmp:
                    tmp.write(api_file.read_text(encoding="utf-8")); temp_path = tmp.name
                check = subprocess.run([node, "--check", temp_path], capture_output=True, text=True)
                if check.returncode:
                    errors.append(f"{api_file.relative_to(root)}: JS syntax error: {check.stderr.strip()}")
            finally:
                try: Path(temp_path).unlink(missing_ok=True)
                except UnboundLocalError: pass
    else: warnings.append("Node.js not installed; JavaScript syntax checks skipped.")
    # Check that frontend references to local API endpoints have matching handlers.
    api_dir = root / "api"
    api_names = {p.stem for p in api_dir.glob("*.js")} if api_dir.exists() else set()
    for page in html_files:
        source = page.read_text(encoding="utf-8", errors="replace")
        for route in re.findall(r"[/]api/([a-z0-9-]+)", source, flags=re.I):
            if route not in api_names:
                errors.append(f"{page.relative_to(root)}: referenced API route has no handler: /api/{route}")
    # Guard against accidental committed Google API credentials.
    for source_file in [p for p in root.rglob("*") if p.is_file() and p.suffix.lower() in {".js", ".html", ".json", ".py"}]:
        source = source_file.read_text(encoding="utf-8", errors="replace")
        if re.search(r"AIza[0-9A-Za-z_-]{30,}", source):
            errors.append(f"{source_file.relative_to(root)}: possible hard-coded Google API key")
    print(f"Site audit: {len(html_files)} HTML pages, {len(errors)} errors, {len(warnings)} warnings")
    for item in errors: print("ERROR:", item)
    for item in warnings: print("WARN :", item)
    return 1 if errors else 0

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1], help="site root")
    sys.exit(audit(parser.parse_args().root))
