"""Local slide authoring server. No third-party dependencies required."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import threading
from urllib.parse import unquote, urlsplit
import uuid

from deck import ConflictError, DeckStore, atomic_write

ROOT = Path(__file__).resolve().parent
MAX_DECK = 8 * 1024 * 1024
MAX_ASSET = 250 * 1024 * 1024
MAX_ANNOTATION = 256 * 1024
ANNOTATIONS_FILE = "annotations.json"
ASSET_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".mp4", ".webm", ".mov"}
PUBLIC_FILES = {"editor.html", "present.html", "speaker.html", "index.html", "favicon.ico"}
PUBLIC_FOLDERS = {"css", "js", "vendor", "assets", "design"}


def public_path(root, request_path):
    """An allowlist prevents serving the repository or files outside the app."""
    path = unquote(urlsplit(request_path).path)
    parts = path.lstrip("/").split("/") if path != "/" else ["editor.html"]
    if any(part in {"", ".", ".."} or part.startswith(".") for part in parts):
        return None
    if parts[0] not in PUBLIC_FOLDERS and not (len(parts) == 1 and parts[0] in PUBLIC_FILES):
        return None
    root = Path(root).resolve()
    resolved = (root / Path(*parts)).resolve()
    if not resolved.is_relative_to(root):
        return None
    relative = resolved.relative_to(root)
    if any(part.startswith(".") for part in relative.parts):
        return None
    if relative.parts[0] not in PUBLIC_FOLDERS and not (
            len(relative.parts) == 1 and relative.name in PUBLIC_FILES):
        return None
    return resolved


def asset_name(filename):
    clean = Path(unquote(filename).replace("\\", "/")).name
    extension = Path(clean).suffix.lower()
    if extension not in ASSET_EXTENSIONS:
        raise ValueError("Choose a PNG, JPEG, GIF, WebP, SVG, MP4, WebM or MOV file.")
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(clean).stem).strip("-")[:60] or "media"
    return f"{stem}-{uuid.uuid4().hex[:12]}{extension}"


class AnnotationStore:
    """Editor feedback from the Agentation toolbar, kept in annotations.json for agents to read."""

    def __init__(self, root):
        self.path = Path(root) / ANNOTATIONS_FILE
        self.lock = threading.Lock()

    def read(self):
        try:
            data = json.loads(self.path.read_text())
        except FileNotFoundError:
            return []
        return data.get("annotations", []) if isinstance(data, dict) else []

    def write(self, annotations):
        body = json.dumps({"annotations": annotations}, ensure_ascii=False, indent=2) + "\n"
        atomic_write(self.path, body.encode())

    def upsert(self, items):
        if not isinstance(items, list) or not items:
            raise ValueError("Send one or more annotations.")
        for item in items:
            if not isinstance(item, dict) or not isinstance(item.get("id"), str) or not item["id"]:
                raise ValueError("Each annotation needs an id.")
            if not isinstance(item.get("comment", ""), str):
                raise ValueError("An annotation's comment must be text.")
        with self.lock:
            annotations = self.read()
            index = {a.get("id"): i for i, a in enumerate(annotations)}
            for item in items:
                if item["id"] in index:
                    annotations[index[item["id"]]] = item
                else:
                    index[item["id"]] = len(annotations)
                    annotations.append(item)
            self.write(annotations)
            return annotations

    def delete(self, annotation_id=None):
        with self.lock:
            annotations = [] if annotation_id is None else [
                a for a in self.read() if a.get("id") != annotation_id]
            self.write(annotations)
            return annotations


class SlideServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, root=ROOT):
        self.root = Path(root).resolve()
        self.store = DeckStore(self.root)
        self.annotations = AnnotationStore(self.root)
        super().__init__(address, SlideHandler)


class SlideHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(args[2].root), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        if urlsplit(self.path).path.lower().endswith(".svg"):
            self.send_header("Content-Security-Policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'")
        super().end_headers()

    def json_response(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def valid_host(self):
        try:
            host = urlsplit("http://" + self.headers.get("Host", ""))
            return host.hostname in {"127.0.0.1", "localhost", "::1"} and host.port == self.server.server_port
        except ValueError:
            return False

    def write_allowed(self):
        if not self.valid_host():
            self.json_response(403, {"error": "This server accepts local requests only."})
            return False
        origin = self.headers.get("Origin")
        if origin:
            try:
                parsed = urlsplit(origin)
                valid = (parsed.scheme == "http" and parsed.hostname in {"127.0.0.1", "localhost", "::1"}
                         and parsed.port == self.server.server_port)
            except ValueError:
                valid = False
            if not valid:
                self.json_response(403, {"error": "Open the editor from this local server before saving."})
                return False
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            self.json_response(403, {"error": "Cross-site writes are disabled."})
            return False
        return True

    def read_body(self, limit):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid request length.")
        if length <= 0 or length > limit:
            raise ValueError(f"Request must contain between 1 and {limit // (1024 * 1024)} MB.")
        if self.headers.get("Transfer-Encoding"):
            raise ValueError("Chunked uploads are not supported.")
        body = self.rfile.read(length)
        if len(body) != length:
            raise ValueError("The upload was incomplete. Please try again.")
        return body

    def log_request(self, code="-", size="-"):
        if code == 200 and urlsplit(self.path).path == "/api/deck/revision":
            return
        super().log_request(code, size)

    def do_GET(self):
        if not self.valid_host():
            self.json_response(403, {"error": "This server accepts local requests only."})
            return
        request_path = urlsplit(self.path).path
        if request_path == "/api/deck/revision":
            try:
                self.json_response(200, {"revision": self.server.store.revision()})
            except OSError as error:
                self.json_response(500, {"error": str(error)})
            return
        if request_path == "/api/deck":
            try:
                self.json_response(200, self.server.store.read())
            except (ValueError, OSError) as error:
                self.json_response(500, {"error": str(error)})
            return
        if request_path == "/api/annotations":
            try:
                self.json_response(200, {"annotations": self.server.annotations.read()})
            except (ValueError, OSError) as error:
                self.json_response(500, {"error": str(error)})
            return
        path = public_path(self.server.root, self.path)
        if path is None or not path.is_file():
            self.send_error(404, "File not found")
            return
        # SimpleHTTPRequestHandler uses translate_path below, with our allowlist.
        super().do_GET()

    def do_HEAD(self):
        path = public_path(self.server.root, self.path)
        if not self.valid_host() or path is None or not path.is_file():
            self.send_error(404, "File not found")
            return
        super().do_HEAD()

    def translate_path(self, path):
        return str(public_path(self.server.root, path) or self.server.root / ".not-public")

    def do_PUT(self):
        if not self.write_allowed():
            return
        if urlsplit(self.path).path != "/api/deck":
            self.json_response(404, {"error": "Unknown endpoint."})
            return
        try:
            payload = json.loads(self.read_body(MAX_DECK))
            if not isinstance(payload, dict) or "deck" not in payload or not isinstance(payload.get("revision"), str):
                raise ValueError("Send a deck and the revision you loaded.")
            self.json_response(200, self.server.store.save(payload["deck"], payload["revision"]))
        except ConflictError as error:
            body = {"error": str(error), "revision": error.revision}
            if error.deck is not None:
                body["deck"] = error.deck
            self.json_response(409, body)
        except (ValueError, UnicodeError) as error:
            self.json_response(400, {"error": str(error)})
        except OSError:
            self.json_response(500, {"error": "Could not save the deck. Your previous source is intact; export your edits and retry."})

    def do_DELETE(self):
        if not self.write_allowed():
            return
        path = urlsplit(self.path).path
        if path != "/api/annotations" and not path.startswith("/api/annotations/"):
            self.json_response(404, {"error": "Unknown endpoint."})
            return
        annotation_id = unquote(path[len("/api/annotations/"):]) if path != "/api/annotations" else None
        try:
            self.json_response(200, {"annotations": self.server.annotations.delete(annotation_id)})
        except OSError:
            self.json_response(500, {"error": "Could not save annotations."})

    def do_POST(self):
        if not self.write_allowed():
            return
        if urlsplit(self.path).path == "/api/annotations":
            try:
                payload = json.loads(self.read_body(MAX_ANNOTATION))
                items = payload.get("annotations") if isinstance(payload, dict) else None
                self.json_response(200, {"annotations": self.server.annotations.upsert(items)})
            except (ValueError, UnicodeError) as error:
                self.json_response(400, {"error": str(error)})
            except OSError:
                self.json_response(500, {"error": "Could not save annotations."})
            return
        if urlsplit(self.path).path != "/api/assets":
            self.json_response(404, {"error": "Unknown endpoint."})
            return
        try:
            name = asset_name(self.headers.get("X-Filename", ""))
            body = self.read_body(MAX_ASSET)
            directory = self.server.root / "assets"
            directory.mkdir(exist_ok=True)
            if directory.is_symlink():
                raise ValueError("The assets directory must live inside this project.")
            atomic_write(directory / name, body)
            self.json_response(201, {"url": "/assets/" + name})
        except (ValueError, UnicodeError) as error:
            self.json_response(400, {"error": str(error)})
        except OSError:
            self.json_response(500, {"error": "Could not save the media file. Please retry."})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8766)
    args = parser.parse_args()
    server = SlideServer(("127.0.0.1", args.port))
    print(f"Slide editor: http://127.0.0.1:{server.server_port}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
