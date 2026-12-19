#!/usr/bin/env python3
"""Move files saved by read_file(paths=...) into a local deck copy.
Slides are identified by their <section id="...">; deck.json/deck.css by extension.
Usage: ingest.py <dest_project_dir> [--since EPOCH]"""
import sys, os, re, glob, shutil, json, hashlib
dest = sys.argv[1]
if "--since" not in sys.argv: sys.exit("give --since EPOCH (time before the read_file call)")
since = float(sys.argv[sys.argv.index("--since")+1])
os.makedirs(f'{dest}/slides', exist_ok=True)
moved = changed = 0
for f in sorted(glob.glob('/tmp/claude-tool-results/*/mcp-claude-artifacts-blob-*')):
    if os.path.getmtime(f) < since: continue
    data = open(f, 'rb').read()
    if f.endswith('.html'):
        m = re.match(rb'\s*<section\b[^>]*?\bid="([^"]+)"', data)
        if not m: continue
        out = f'{dest}/slides/{m.group(1).decode()}.html'
    elif f.endswith('.css'):
        out = f'{dest}/deck.css'
    elif f.endswith('.json'):
        try: j = json.loads(data)
        except Exception: continue
        if 'order' not in j: continue
        out = f'{dest}/deck.json'
    else:
        continue
    old = open(out, 'rb').read() if os.path.exists(out) else None
    if old != data: changed += 1; print('changed', out[len(dest)+1:])
    with open(out, 'wb') as w: w.write(data)
    os.remove(f); moved += 1
print(f'moved {moved}, changed {changed}')
