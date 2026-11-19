"""Serve only the local Harry review, the existing broom, and installed Three modules."""
from argparse import ArgumentParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
import threading
import webbrowser

HERE = Path(__file__).resolve().parent
PROJECT = next(parent for parent in HERE.parents if (parent / "node_modules" / "three" / "build").is_dir())
VENDOR = PROJECT / "node_modules" / "three"
BROOM = PROJECT / "assets/park/player-harry-nimbus-k/classroom-20261118/nimbus.glb"

class ReviewHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        request = unquote(urlsplit(path).path)
        routes = {"/": HERE / "preview.html", "/preview.html": HERE / "preview.html",
                  "/preview.js": HERE / "preview.js", "/harry.glb": HERE / "harry.glb",
                  "/previous.glb": HERE.parent / "attempt19" / "harry.glb", "/nimbus.glb": BROOM,
                  "/park-rendering.js": PROJECT / "src" / "park-rendering.js"}
        if request in routes:
            return str(routes[request])
        if request.startswith("/vendor/") and "\\" not in request:
            candidate = (VENDOR / request.removeprefix("/vendor/")).resolve()
            if candidate.is_relative_to(VENDOR) and candidate.is_file():
                return str(candidate)
        return str(HERE / ".no-route")

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), ReviewHandler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        if not args.no_browser:
            threading.Timer(.2, webbrowser.open, args=(url,)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
