import copy
import http.client
import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from deck import ConflictError, DeckStore, migrate, validate
from build import render, slide_markup
from server import SlideServer, asset_name, public_path


class DeckTests(unittest.TestCase):
    def setUp(self):
        self.original = [
            {"section": "First", "slides": [
                {"kind": "title", "title": "A talk", "notes": "Welcome"},
                {"kind": "text", "title": "An idea", "notes": "Details", "custom": 3},
            ]},
            {"section": "Second", "slides": [
                {"kind": "demo", "title": "A demo", "notes": "Play", "media": "Clip"},
            ]},
        ]
        self.deck = migrate(self.original)

    def test_migration_preserves_content_and_divider_positions(self):
        self.assertEqual([s["title"] for s in self.deck["slides"]],
                         ["A talk", "First", "An idea", "Second", "A demo"])
        self.assertEqual(self.deck["slides"][2]["custom"], 3)
        self.assertEqual(migrate(self.original), self.deck)
        self.assertEqual(migrate(self.deck), self.deck)

    def test_full_legacy_deck_has_44_slides_with_unique_stable_ids(self):
        # Keep this fixture independent of the live deck that the user edits.
        data = [{"section": f"Section {section}", "slides": [
            {"kind": "title" if section == index == 0 else "text",
             "title": f"Slide {section}-{index}", "notes": f"Notes {section}-{index}"}
            for index in range(count)
        ]} for section, count in enumerate([9, 8, 16, 7])]
        deck = migrate(data)
        self.assertEqual(len(deck["slides"]), 44)
        self.assertEqual(len({s["id"] for s in deck["slides"]}), 44)
        original = [slide for section in data for slide in section["slides"]]
        migrated = [slide for slide in deck["slides"] if slide["kind"] != "divider"]
        self.assertEqual([(s["title"], s["notes"]) for s in migrated],
                         [(s["title"], s["notes"]) for s in original])

    def test_invalid_decks_are_rejected(self):
        for modify in [
            lambda d: d["slides"].clear(),
            lambda d: d["slides"].append(copy.deepcopy(d["slides"][0])),
            lambda d: d["slides"][0].update(notes=123),
            lambda d: d["slides"][0].update(mediaSrc="javascript:alert(1)"),
            lambda d: d["slides"][0].update(kind="unknown"),
            lambda d: d["slides"][0].update(kind=[]),
        ]:
            with self.subTest(modify=modify):
                deck = copy.deepcopy(self.deck)
                modify(deck)
                with self.assertRaises(ValueError):
                    validate(deck)

    def test_save_reorders_html_and_prevents_stale_writes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "slides.json").write_text(json.dumps(self.deck))
            store = DeckStore(root)
            snapshot = store.read()
            changed = copy.deepcopy(snapshot["deck"])
            changed["slides"].reverse()
            result = store.save(changed, snapshot["revision"])
            self.assertNotEqual(result["revision"], snapshot["revision"])
            page = (root / "index.html").read_text()
            self.assertLess(page.index('>A demo</h2>'), page.index('>A talk</h1>'))
            with self.assertRaises(ConflictError):
                store.save(self.deck, snapshot["revision"])
            before = (root / "slides.json").read_bytes()
            invalid = copy.deepcopy(changed)
            invalid["slides"][0]["notes"] = None
            with self.assertRaises(ValueError):
                store.save(invalid, result["revision"])
            self.assertEqual((root / "slides.json").read_bytes(), before)

    def test_render_escapes_text_and_sandboxes_custom_html(self):
        self.deck["slides"][0].update(title="<script>unsafe</script>",
                                      html='<script>alert(1)</script><svg></svg>')
        page = render(self.deck)
        self.assertIn("&lt;script&gt;unsafe&lt;/script&gt;", page)
        self.assertIn('sandbox=""', page)
        self.assertIn("srcdoc=", page)
        self.assertNotIn("<script>alert(1)</script>", page)

    def test_body_uses_shared_paragraph_and_bullet_structure(self):
        slide = self.deck["slides"][0]
        slide["body"] = "First <paragraph>\nSecond line\n\n- One\n* Two"
        markup = slide_markup(slide)
        self.assertIn('<div class="body" data-field="body" data-plain="false">', markup)
        self.assertIn('<p>First &lt;paragraph&gt;<br>Second line</p>', markup)
        self.assertIn('<ul><li>One</li><li>Two</li></ul>', markup)

    def test_heading_emphasis_preserves_breaks_and_escapes_html(self):
        slide = self.deck["slides"][0]
        slide["title"] = 'A *lighter <phrase>*\n& an unmatched * and **literal**'
        markup = slide_markup(slide)
        self.assertIn('<h1>A <span class="heading-em">lighter &lt;phrase&gt;</span>\n&amp; an unmatched * and **literal**</h1>', markup)
        self.assertNotIn('<phrase>', markup)

    def test_media_wrappers_types_and_custom_visual_precedence(self):
        slide = self.deck["slides"][0]
        slide.update(media="Description", mediaSrc="assets/demo.MP4?version=1")
        markup = slide_markup(slide)
        self.assertIn('class="media-frame video"', markup)
        self.assertIn('controls playsinline', markup)
        slide["mediaType"] = "image"
        self.assertIn('class="media-frame image"', slide_markup(slide))
        slide["html"] = '<style>svg {color: red;}</style><svg></svg>'
        markup = slide_markup(slide)
        self.assertIn('class="custom-html"', markup)
        self.assertIn('sandbox=""', markup)
        self.assertNotIn('class="media-frame', markup)
        self.assertNotIn('class="media visual"', markup)

    def test_background_and_divider_use_shared_styles_and_contrast(self):
        slide = self.deck["slides"][1]
        slide.pop("sub")
        slide.update(background="#ffffff", body="Not displayed", media="Not displayed")
        markup = slide_markup(slide, 3)
        # The old white default is a legacy value: the divider takes the section role's ground.
        self.assertIn('class="k-divider divider theme role-section mark-margin on-dark"', markup)
        self.assertIn('<p class="num">3</p>', markup)
        self.assertIn('data-background-color="#673C34"', markup)
        self.assertNotIn('has-media', markup)
        self.assertNotIn('Not displayed', markup)
        page = render(self.deck)
        self.assertIn('href="css/slides.css"', page)
        self.assertIn('href="css/theme.css"', page)
        self.assertIn('fonts.googleapis.com/css2?family=Inter+Tight', page)
        self.assertIn('<script src="js/theme-data.js"></script>\n<script src="js/theme-runtime.js"></script>', page)
        self.assertIn("DeckThemeRuntime.applyCustom(section)", page)
        self.assertIn("DeckThemeRuntime.clearMarks(s)", page)
        self.assertNotIn("#0f3b3a", page.lower())

    def test_public_paths_block_traversal_hidden_and_external_symlinks(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "editor.html").write_text("editor")
            self.assertEqual(public_path(root, "/"), root.resolve() / "editor.html")
            for path in ["/.git/config", "/.lane/trees/foo", "/../secret", "/%2e%2e/secret", "/slides.json"]:
                self.assertIsNone(public_path(root, path))
            (root / "escape").symlink_to(root.parent)
            self.assertIsNone(public_path(root, "/escape/secret"))
            (root / "assets").mkdir()
            (root / "slides-link.json").write_text("private")
            (root / "assets" / "source.json").symlink_to(root / "slides-link.json")
            self.assertIsNone(public_path(root, "/assets/source.json"))

    def test_asset_name_does_not_accept_paths_or_active_documents(self):
        self.assertTrue(asset_name("../hello%20world.PNG").endswith(".png"))
        for name in ["evil.html", "script.js", "no-extension"]:
            with self.assertRaises(ValueError):
                asset_name(name)

    def test_failed_source_write_restores_generated_page(self):
        import deck as deck_module
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "slides.json"
            source.write_text(json.dumps(self.deck))
            output = root / "index.html"
            output.write_text("original page")
            store = DeckStore(root)
            snapshot = store.read()
            original_write = deck_module.atomic_write

            def fail_source(path, content):
                if Path(path).name == "slides.json":
                    raise OSError("disk full")
                original_write(path, content)

            with patch("deck.atomic_write", side_effect=fail_source):
                with self.assertRaises(OSError):
                    store.save(self.deck, snapshot["revision"])
            self.assertEqual(output.read_text(), "original page")
            self.assertEqual(store.read(), snapshot)


class HttpTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.deck = {"version": 2, "title": "Test", "slides": [
            {"id": "one", "kind": "text", "title": "One", "notes": "Notes"},
            {"id": "two", "kind": "visual", "title": "Two", "notes": ""},
        ]}
        (self.root / "slides.json").write_text(json.dumps(self.deck))
        (self.root / "editor.html").write_text("editor")
        self.server = SlideServer(("127.0.0.1", 0), self.root)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.directory.cleanup()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return response.status, data

    def test_api_roundtrip_conflict_and_cross_origin_guard(self):
        status, raw = self.request("GET", "/api/deck")
        self.assertEqual(status, 200)
        payload = json.loads(raw)
        payload["deck"]["slides"].reverse()
        status, raw = self.request("PUT", "/api/deck", json.dumps(payload))
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(raw)["deck"]["slides"][0]["id"], "two")
        self.assertEqual(self.request("PUT", "/api/deck", json.dumps(payload))[0], 409)
        self.assertEqual(self.request("PUT", "/api/deck", json.dumps(payload),
                                      {"Origin": "https://example.com"})[0], 403)
        self.assertEqual(self.request("GET", "/.git/config")[0], 404)

    def test_asset_upload_and_root_route(self):
        self.assertEqual(self.request("GET", "/"), (200, b"editor"))
        content = b"fake-test-image"
        status, raw = self.request("POST", "/api/assets", content,
                                   {"X-Filename": "picture.png", "Content-Type": "image/png"})
        self.assertEqual(status, 201)
        url = json.loads(raw)["url"]
        self.assertEqual(self.request("GET", url), (200, content))
        self.assertEqual(self.request("POST", "/api/assets", b"bad",
                                     {"X-Filename": "bad.html"})[0], 400)


if __name__ == "__main__":
    unittest.main()
