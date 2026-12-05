"""Serves the app on http://localhost:8000 and proxies /fetch?url=... for the few sites the app reads
(they send no CORS headers): hopamchuan song pages, Apple Music search + 30s preview audio."""
import functools, http.server, os, urllib.parse, urllib.request

PORT = 8000
# only these hosts (and their subdomains), so this can't be used as an open proxy
ALLOWED = ("hopamchuan.com", "itunes.apple.com", "deezer.com", "dzcdn.net")


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path != "/fetch":
            return super().do_GET()
        target = urllib.parse.parse_qs(u.query).get("url", [""])[0]
        t = urllib.parse.urlparse(target)
        host = t.hostname or ""
        if t.scheme not in ("http", "https") or not any(host == a or host.endswith("." + a) for a in ALLOWED):
            return self.send_error(400, "Only hopamchuan.com links are supported")
        try:
            req = urllib.request.Request(target, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=15) as r:
                body, ctype = r.read(), r.headers.get("Content-Type", "application/octet-stream")
        except Exception as e:
            return self.send_error(502, f"Fetch failed: {e}")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    handler = functools.partial(Handler, directory=os.path.dirname(os.path.abspath(__file__)))
    print(f"Open http://localhost:{PORT}")
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
