import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path


SCRIPT_PATH = Path(__file__).with_name("staged_secret_scan.py")
SPEC = importlib.util.spec_from_file_location("staged_secret_scan", SCRIPT_PATH)
staged_secret_scan = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(staged_secret_scan)


class StagedSecretScanTests(unittest.TestCase):
    def test_reads_staged_blob_instead_of_modified_worktree_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            subprocess.run(["git", "init", "-q"], cwd=root, check=True)
            path = root / "sample.txt"
            path.write_text("staged snapshot\n")
            subprocess.run(["git", "add", "sample.txt"], cwd=root, check=True)
            path.write_text("different worktree snapshot\n")

            content = staged_secret_scan.read_staged_blob(root, "sample.txt")

        self.assertEqual(content, b"staged snapshot\n")

    def test_range_mode_lists_changed_files_and_reads_them_at_head(self):
        """CI escanea lo que cambió entre dos commits, en su versión final."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            git = lambda *args: subprocess.run(["git", *args], cwd=root, check=True, capture_output=True)
            git("init", "-q")
            git("config", "user.email", "ci@example.invalid")
            git("config", "user.name", "CI")
            (root / "old.txt").write_text("sin cambios\n")
            (root / "edited.txt").write_text("v1\n")
            git("add", ".")
            git("commit", "-qm", "base")
            base = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root, text=True).strip()
            (root / "edited.txt").write_text("v2\n")
            (root / "new.txt").write_text("nuevo\n")
            (root / "old.txt").unlink()
            git("add", "-A")
            git("commit", "-qm", "cambios")

            paths = staged_secret_scan.range_paths(root, f"{base}..HEAD")
            content = staged_secret_scan.read_blob_at(root, "HEAD", "edited.txt")

        self.assertEqual(sorted(paths), ["edited.txt", "new.txt"])
        self.assertEqual(content, b"v2\n")

    def test_lock_normalization_removes_hashes_but_keeps_dependency_urls(self):
        package_lock = b'{"packages":{"":{"resolved":"https://example.invalid/pkg.tgz","integrity":"sha512-dummyhash"}}}'
        uv_lock = b'sdist = { url = "https://example.invalid/pkg.tar.gz", hash = "sha256:abcdef0123456789", size = 42 }\n'

        npm_scan = staged_secret_scan.normalize_for_scan("frontend/package-lock.json", package_lock)
        uv_scan = staged_secret_scan.normalize_for_scan("backend/uv.lock", uv_lock)

        self.assertIn(b"https://example.invalid/pkg.tgz", npm_scan)
        self.assertNotIn(b"sha512-dummyhash", npm_scan)
        self.assertIn(b"https://example.invalid/pkg.tar.gz", uv_scan)
        self.assertNotIn(b"abcdef0123456789", uv_scan)


if __name__ == "__main__":
    unittest.main()
