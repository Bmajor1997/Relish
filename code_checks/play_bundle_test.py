"""The checks a Google Play bundle passes before it is kept: its signature, and the server it will use."""
import importlib.util
import json
import pathlib
import subprocess
import tempfile
import threading
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = pathlib.Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("check_play_backend", ROOT / "security/check-play-backend.py")
backend = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(backend)
KEY_ENTRY = "synthetic"


def run(*args):
    return subprocess.run(args, capture_output=True, text=True, timeout=120, check=False)


class SignatureTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.directory.cleanup)
        cls.at = pathlib.Path(cls.directory.name)
        cls.prints = {name: cls.make_key(name) for name in ("upload", "other")}

    @classmethod
    def make_key(cls, name):
        store = str(cls.at / name)
        secret = ["-storepass", KEY_ENTRY]
        made = run("keytool", "-genkeypair", "-keystore", store, *secret, "-alias", "key", "-keyalg", "RSA",
                   "-dname", f"CN={name}", "-validity", "30")
        assert made.returncode == 0, made.stdout + made.stderr
        listing = run("keytool", "-list", "-v", "-keystore", store, *secret).stdout
        return next(line.split("SHA256:")[1].strip() for line in listing.splitlines() if "SHA256:" in line)

    def bundle(self, key=None):
        path = self.at / f"{self.id()}.aab"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("base/dex/classes.dex", "code")
            archive.writestr("BundleConfig.pb", "config")
        if key:
            self.sign(path, key)
        return path

    def sign(self, path, key):
        signed = run("jarsigner", "-keystore", str(self.at / key), "-storepass", KEY_ENTRY, str(path), "key")
        self.assertEqual(signed.returncode, 0, signed.stdout + signed.stderr)

    def verify(self, path, *expected):
        return run("java", str(ROOT / "security/VerifyPlayBundle.java"), str(path), *expected)

    def test_the_expected_certificate_passes(self):
        result = self.verify(self.bundle("upload"), self.prints["upload"])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("2 bundle entries", result.stdout)

    def test_another_certificate_is_refused(self):
        result = self.verify(self.bundle("other"), self.prints["upload"])
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Unexpected upload certificate", result.stderr)

    def test_without_a_known_certificate_it_must_still_be_signed(self):
        signed = self.verify(self.bundle("upload"), "")
        self.assertEqual(signed.returncode, 0, signed.stderr)
        self.assertIn(self.prints["upload"].replace(":", "").lower(), signed.stdout)
        unsigned = self.verify(self.bundle(), "")
        self.assertNotEqual(unsigned.returncode, 0)
        self.assertIn("signer count", unsigned.stderr)

    def test_a_file_added_after_signing_is_refused(self):
        path = self.bundle("upload")
        with zipfile.ZipFile(path, "a") as archive:
            archive.writestr("base/dex/extra.dex", "added")
        result = self.verify(path, self.prints["upload"])
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("extra.dex", result.stderr)


class BackendTest(unittest.TestCase):
    def serve(self, answers):
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                status, kind, body = answers[self.path]
                self.send_response(status)
                self.send_header("Content-Type", kind)
                if status == 302:
                    self.send_header("Location", "/privacy")
                self.end_headers()
                self.wfile.write(body.encode())

            def log_message(self, *_):
                pass

        server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return f"http://127.0.0.1:{server.server_port}/"

    healthy = {
        "/healthz": (200, "application/json", json.dumps({"ok": True})),
        "/privacy": (200, "text/html", "<p>Privacy</p>"),
        "/terms": (200, "text/html", "<p>Terms</p>"),
        "/api/allowance": (401, "application/json", "{}"),
    }

    def test_a_working_server_passes(self):
        backend.check_backend(self.serve(self.healthy))

    def test_a_server_that_is_not_ready_is_refused(self):
        for path, answer in {
            "/healthz": (200, "application/json", json.dumps({"ok": False})),
            "/privacy": (200, "text/plain", "Privacy"),
            "/terms": (302, "text/html", ""),
            "/api/allowance": (200, "application/json", "{}"),
        }.items():
            with self.subTest(path=path), self.assertRaises(ValueError):
                backend.check_backend(self.serve({**self.healthy, path: answer}))


if __name__ == "__main__":
    unittest.main()
