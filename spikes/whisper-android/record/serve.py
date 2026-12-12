#!/usr/bin/env python3
"""Spike: serve the recording page and receive the recordings (specs/006-whisper-spike).
   python3 serve.py   # then:  adb reverse tcp:8765 tcp:8765   and open http://localhost:8765/ in Chrome on the tablet
Recordings are saved in ~/Projects/whispercpp-spike/audio/owner/<id>.<ext>. Fictional texts only."""
import json, os, re
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.expanduser('~/Projects/whispercpp-spike/audio/owner')
SCRIPTS = os.path.join(HERE, '..', '..', '..', 'server', 'test', 'eval', 'spike-scripts.json')
ORDER = ['sv-1', 'sv-2', 'sv-3', 'sv-4', 'mix-1', 'en-1', 'en-2', 'sv-min1', 'en-min1']
EXT = {'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3'}

class H(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype):
        self.send_response(code); self.send_header('content-type', ctype); self.send_header('content-length', str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/':
            self._send(200, open(os.path.join(HERE, 'index.html'), 'rb').read(), 'text/html; charset=utf-8')
        elif path == '/scripts.json':
            items = {i['id']: i for i in json.load(open(SCRIPTS, encoding='utf-8'))['items']}
            done = {re.sub(r'\..*', '', f) for f in os.listdir(OUT)} if os.path.isdir(OUT) else set()
            self._send(200, json.dumps([{**items[i], 'done': i in done} for i in ORDER]).encode(), 'application/json')
        else:
            self._send(404, b'not found', 'text/plain')
    def do_POST(self):
        q = parse_qs(urlparse(self.path).query)
        rid = q.get('id', [''])[0]
        if not re.fullmatch(r'[a-z0-9-]+', rid) or rid not in ORDER:
            return self._send(400, b'bad id', 'text/plain')
        ctype = self.headers.get('content-type', '').split(';')[0].strip()
        ext = EXT.get(ctype, 'webm')
        data = self.rfile.read(int(self.headers.get('content-length', 0)))
        os.makedirs(OUT, exist_ok=True)
        for old in os.listdir(OUT):  # a new take replaces the old one
            if re.sub(r'\..*', '', old) == rid: os.remove(os.path.join(OUT, old))
        with open(os.path.join(OUT, f'{rid}.{ext}'), 'wb') as f: f.write(data)
        print(f'saved {rid}.{ext} ({len(data)} bytes, {self.headers.get("content-type")})', flush=True)
        self._send(200, b'ok', 'text/plain')
    def log_message(self, *a): pass

if __name__ == '__main__':
    HTTPServer(('127.0.0.1', 8765), H).serve_forever()
