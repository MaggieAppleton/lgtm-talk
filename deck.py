"""Deck migration, validation and revision-checked local persistence."""
import copy
import hashlib
import json
import os
from pathlib import Path
import tempfile
import threading
from urllib.parse import urlsplit

from theme import ROLES as THEME_ROLES

KINDS = {"title", "divider", "text", "visual", "demo"}
TEXT_FIELDS = {"title", "sub", "body", "notes", "media", "mediaSrc", "mediaType", "background", "html", "themeRole"}


def migrate(data):
    """Flatten the original section-based source, including its implicit dividers."""
    if isinstance(data, dict):
        return copy.deepcopy(data)
    if not isinstance(data, list) or not data:
        raise ValueError("Expected a deck or a non-empty list of sections.")
    slides = []
    for number, section in enumerate(data, 1):
        if not isinstance(section, dict) or not isinstance(section.get("slides"), list):
            raise ValueError("Each section must contain slides.")
        divider = {
            "id": f"section-{number}", "kind": "divider", "title": section["section"],
            "sub": str(number), "notes": f"Section {number}.", "background": "#0f3b3a",
        }
        if number > 1:
            slides.append(divider)
        for index, original in enumerate(section["slides"]):
            slide = copy.deepcopy(original)
            slide.setdefault("id", f"slide-{number}-{index + 1}")
            slide.setdefault("notes", "")
            slides.append(slide)
            if number == 1 and slide["kind"] == "title":
                slides.append(copy.deepcopy(divider))
    return {"version": 2, "title": slides[0]["title"], "slides": slides}


def validate(deck):
    if not isinstance(deck, dict) or deck.get("version") != 2:
        raise ValueError("Deck version must be 2.")
    if not isinstance(deck.get("title"), str):
        raise ValueError("Deck title must be text.")
    slides = deck.get("slides")
    if not isinstance(slides, list) or not 1 <= len(slides) <= 1000:
        raise ValueError("A deck must have between 1 and 1,000 slides.")
    ids = set()
    for index, slide in enumerate(slides):
        label = f"Slide {index + 1}"
        if not isinstance(slide, dict):
            raise ValueError(f"{label} must be an object.")
        slide_id = slide.get("id")
        if not isinstance(slide_id, str) or not slide_id or len(slide_id) > 160 or slide_id in ids:
            raise ValueError(f"{label} must have a unique, non-empty id.")
        ids.add(slide_id)
        if not isinstance(slide.get("kind"), str) or slide["kind"] not in KINDS:
            raise ValueError(f"{label} has an unknown layout.")
        if not isinstance(slide.get("title"), str) or not isinstance(slide.get("notes"), str):
            raise ValueError(f"{label} title and notes must be text.")
        for field in TEXT_FIELDS & slide.keys():
            if not isinstance(slide[field], str) or len(slide[field]) > 1_000_000:
                raise ValueError(f"{label} {field} must be text under 1 MB.")
        if "themeRole" in slide and slide["themeRole"] not in THEME_ROLES:
            raise ValueError(f"{label} theme role must be one of {', '.join(THEME_ROLES)}, or absent for Auto.")
        if slide.get("mediaType") and slide["mediaType"] not in {"image", "video"}:
            raise ValueError(f"{label} media type must be image or video.")
        source = slide.get("mediaSrc", "")
        if source:
            if urlsplit(source).scheme.lower() not in {"", "https", "http"} or source.startswith("//"):
                raise ValueError(f"{label} media must use a relative path or an HTTP(S) URL.")
    json.dumps(deck, allow_nan=False)
    return deck


def encode(deck):
    return (json.dumps(deck, ensure_ascii=False, indent=2, allow_nan=False) + "\n").encode()


def atomic_write(path, content):
    """Replace one file only after the complete contents have reached disk."""
    path = Path(path)
    descriptor, name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


class ConflictError(Exception):
    def __init__(self, revision):
        super().__init__("The deck changed elsewhere. Reload before saving again; export your edits first.")
        self.revision = revision


class DeckStore:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.path = self.root / "slides.json"
        self.lock = threading.RLock()

    def read(self):
        with self.lock:
            raw = self.path.read_bytes()
            deck = migrate(json.loads(raw))
            validate(deck)
            return {"deck": deck, "revision": hashlib.sha256(raw).hexdigest()}

    def save(self, deck, revision):
        from build import render
        validate(deck)
        content = encode(deck)
        page = render(deck).encode()
        with self.lock:
            current = self.read()
            if revision != current["revision"]:
                raise ConflictError(current["revision"])
            output = self.root / "index.html"
            old_page = output.read_bytes() if output.exists() else None
            # The source is the commit point. Roll back generated HTML if it fails.
            atomic_write(output, page)
            try:
                atomic_write(self.path, content)
            except OSError:
                if old_page is None:
                    output.unlink(missing_ok=True)
                else:
                    atomic_write(output, old_page)
                raise
            return {"deck": copy.deepcopy(deck), "revision": hashlib.sha256(content).hexdigest()}
