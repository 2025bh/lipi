#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Bundle RIDGELINE into one offline HTML file."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CSS = (ROOT / "src" / "style.css").read_text(encoding="utf-8")
INDEX = (ROOT / "index.html").read_text(encoding="utf-8")
SCRIPTS = [
    "vendor/three.min.js",
    "src/core.js",
    "src/terrain.js",
    "src/physics.js",
    "src/car.js",
    "src/game.js",
]

start = INDEX.find("<body>")
end = INDEX.find("<script")
if start < 0 or end < 0:
    raise SystemExit("index.html is missing <body> or scripts")
body = INDEX[start:end]
chunks = []
for rel in SCRIPTS:
    text = (ROOT / rel).read_text(encoding="utf-8")
    text = text.replace("</script", "<\\/script")
    chunks.append("<script>\n" + text + "\n</script>")

html = (
    "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n"
    "<meta charset=\"UTF-8\" />\n"
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n"
    "<title>RIDGELINE · 黑松山径</title>\n<style>\n"
    + CSS
    + "\n</style>\n</head>\n"
    + body
    + "\n".join(chunks)
    + "\n</body>\n</html>\n"
)
out = ROOT / "RIDGELINE.html"
out.write_text(html, encoding="utf-8")
print("wrote %s (%d bytes)" % (out.name, out.stat().st_size))
