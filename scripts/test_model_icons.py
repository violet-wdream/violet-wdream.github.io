"""Offline regression checks. All output stays in a temporary directory."""
import contextlib
import io
import json
import runpy
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image

gen = runpy.run_path(str(Path(__file__).with_name("generate-model-icons.py")))


class PipelineTests(unittest.TestCase):
    def test_alpha_and_connectivity(self):
        image = Image.new("RGBA", (128, 128), (200, 180, 170, 128))
        avatar = gen["make_avatar"](image, (0, 0, 128, 128))
        self.assertEqual(avatar.getpixel((1, 1)), (200, 180, 170, 128))
        mask = np.eye(12, dtype=bool)
        self.assertEqual(gen["alpha_bbox"](mask * 10), (0, 0, 12, 12))
        self.assertIsNone(gen["alpha_bbox"](mask * 8))
        flood = gen["wavefront_connected"]
        expected = flood(mask, [(0, 0)], 5)
        self.assertEqual(expected.sum(), 6)
        with patch.dict(flood.__globals__, binary_dilation=None):
            np.testing.assert_array_equal(flood(mask, [(0, 0)], 5), expected)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.public = self.root / "public"
        self.manifest = self.root / "published.json"
        self.queue = self.root / "review-queues.json"
        self.captures = self.root / "captures.json"
        self.overrides = self.root / "overrides.json"
        self.model = {"kind": "live2d", "index": 0, "name": "test", "pngFile": "test.png"}
        self.captures.write_text(json.dumps([self.model]))
        self.key = gen["make_base_key"](self.model)
        self.override = {"avatarBox": [320, 120, 480, 280], "focus": {"x": 50, "y": 25}}
        self.overrides.write_text(json.dumps({self.key: self.override}))
        (self.root / "raw").mkdir()
        Image.new("RGBA", (1024, 1024), "white").save(self.root / "raw" / "test.png")
        self.existing = {"kind": "spine", "index": 0, "thumb": "old.webp", "avatar": "old.webp",
                         "focus": {"x": 20, "y": 40}, "coverScale": 1}
        for folder in ("avatars", "thumbs"):
            (self.public / folder).mkdir(parents=True)
            (self.public / folder / "old.webp").write_bytes(b"old")
        self.manifest.write_text(json.dumps([self.existing]))

    def run_stage(self, stage="generate", *extra):
        args = ["generator", "--stage", stage, "--captures-dir", str(self.root), "--out-public-dir",
                str(self.public), "--out-manifest", str(self.manifest), "--overrides", str(self.overrides), *extra]
        catalog = {("live2d", 0): self.key, ("spine", 0): "old"}
        with patch.object(sys, "argv", args), patch.dict(gen["main"].__globals__, model_catalog=lambda: catalog):
            with contextlib.redirect_stdout(io.StringIO()):
                gen["main"]()
        return json.loads(self.queue.read_bytes())

    def test_renaming_live2d_keeps_override_cache_and_icon_id(self):
        self.model["id"] = self.model["name"]
        self.captures.write_text(json.dumps([self.model]))
        self.run_stage()
        self.model["name"] = "新的显示名称"
        self.captures.write_text(json.dumps([self.model]))
        report = self.run_stage()
        item = report["items"][0]
        self.assertEqual(item["name"], self.model["name"])
        self.assertEqual(item["baseKey"], self.key)
        self.assertEqual(item["reviewStatus"], "override")
        self.assertFalse(any(report["stats"].values()))
        self.run_stage("finalize")
        self.assertEqual(json.loads(self.manifest.read_text())[0]["id"], "test")

    def test_preview_cache_and_publish(self):
        report = self.run_stage()
        self.assertEqual(report["items"][0]["route"], "manual-queue")
        self.assertEqual(report["items"][0]["reviewStatus"], "override")
        self.assertEqual(json.loads(self.manifest.read_text()), [self.existing])
        self.assertEqual(len(list(self.public.rglob("*.webp"))), 2)
        with self.assertRaisesRegex(ValueError, "Step 01"):
            self.run_stage("finalize", "--high-threshold", "0.90")
        self.assertFalse(any(self.run_stage("generate", "--high-threshold", "0.90")["stats"].values()))
        self.override["focus"]["x"] = 63
        self.overrides.write_text(json.dumps({self.key: self.override}))
        saved = self.run_stage("finalize", "--high-threshold", "0.90")
        self.assertFalse(any(saved["stats"].values()))
        new, old = json.loads(self.manifest.read_text())
        self.assertEqual(old, self.existing)
        self.assertEqual(new["focus"]["x"], 63)
        self.override["avatarBox"] = [100, 100, 300, 300]
        self.overrides.write_text(json.dumps({self.key: self.override}))
        stats = self.run_stage()["stats"]
        self.assertEqual(stats, {"analyzed": 0, "thumbs": 0, "avatars": 1, "auto": 0})

    def test_batch_limits_review_and_publish_to_selected_models(self):
        self.model["fingerprint"] = "a" * 64
        unselected = {"kind": "spine", "index": 0, "name": "old", "error": "outside scope"}
        self.captures.write_text(json.dumps([self.model, unselected]))
        args = ("--selection", "live2d:0", "--scope", '{"mode":"custom","group":"Other"}')
        report = self.run_stage("generate", *args)
        self.assertEqual(report["summary"]["total"], 1)
        self.assertEqual(report["scope"]["group"], "Other")
        with self.assertRaisesRegex(ValueError, "Step 01"):
            self.run_stage("finalize", "--selection", "spine:0")
        with self.assertRaisesRegex(ValueError, "missing capture"):
            self.run_stage("generate", "--selection", "live2d:1")
        self.run_stage("finalize", *args)
        new, old = json.loads(self.manifest.read_text())
        self.assertEqual(old, self.existing)
        self.assertEqual(new["sourceHash"], self.model["fingerprint"])

    def test_failed_capture_and_unapproved_low_block_publication(self):
        self.overrides.write_text("{}")
        self.run_stage()
        with self.assertRaisesRegex(ValueError, "LOW"):
            self.run_stage("finalize")
        self.captures.write_text('[{"kind":"live2d","index":0,"error":"capture failed"}]')
        self.assertEqual(self.run_stage()["summary"]["errors"], 1)
        with self.assertRaisesRegex(ValueError, "capture failed"):
            self.run_stage("finalize")
        self.assertEqual(json.loads(self.manifest.read_text()), [self.existing])

    def test_io_failure_rolls_back_files(self):
        self.run_stage()
        def fail_manifest(path, data):
            if path == self.manifest:
                raise OSError("write failed")
            gen["atomic_write"](path, data)

        with patch.dict(gen["main"].__globals__, atomic_write=fail_manifest):
            with self.assertRaisesRegex(OSError, "write failed"):
                self.run_stage("finalize")
        self.assertEqual(len(list(self.public.rglob("*.webp"))), 2)


if __name__ == "__main__":
    unittest.main()
