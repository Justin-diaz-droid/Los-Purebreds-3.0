#!/usr/bin/env python3
"""Project checker. Run:  python3 tools/check_project.py
Checks that (1) the project stays under the file limit, (2) every JS import resolves,
(3) every assets/ file mentioned in the code exists, and (4) every file in public/assets is actually used."""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIMIT = 75   # raised from 60 when the old assets, Linux page and privacy page were brought back
ALLOW = {"assets/docs_logo.png"}   # byte-for-byte copy of gdocs_logo.png, kept because the old site had both
SKIP = {"node_modules", ".wrangler", ".git"}
files = [p for p in ROOT.rglob("*") if p.is_file() and not (set(p.relative_to(ROOT).parts) & SKIP) and p.name != ".dev.vars"]
problems = []

print(f"{len(files)} files (limit {LIMIT})")
if len(files) > LIMIT: problems.append("too many files")

code = [p for p in files if p.suffix in {".js", ".mjs", ".html", ".css"}]
text = {p: p.read_text(encoding="utf8") for p in code}

for p, t in text.items():
    if p.suffix not in {".js", ".mjs"}: continue
    for m in re.finditer(r'(?:from|import)\s*\(?\s*"(\.{1,2}/[^"]+)"', t):
        if not (p.parent / m.group(1)).resolve().exists():
            problems.append(f"{p.relative_to(ROOT)}: missing import {m.group(1)}")

assets = {str(p.relative_to(ROOT / "public")) for p in files if (ROOT / "public" / "assets") in p.parents}
blob = "\n".join(text.values())
icon_names = set(re.findall(r'icon: "(\w+)"', blob)) | set(re.findall(r'\["(\w+)", "[^"]+"(?:, "(\w+)")?\]', blob)[0:0])
for a in sorted(assets):
    stem = a.split("/")[-1]
    used = a in blob or a in ALLOW or (a.startswith("assets/icons/") and stem[:-4] in blob) or any(stem in line for line in blob.splitlines())
    if not used: problems.append(f"unused asset: {a}")
for ref in set(re.findall(r'assets/[\w/.-]+\.\w+', blob)):
    if ref not in assets: problems.append(f"missing asset: {ref}")

print("OK" if not problems else "\n".join(problems))
sys.exit(1 if problems else 0)
