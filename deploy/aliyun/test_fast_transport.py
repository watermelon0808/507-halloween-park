import gzip
import hashlib
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import production


class FastTransportTests(unittest.TestCase):
    def setUp(self):
        disposable = tempfile.TemporaryDirectory()
        self.addCleanup(disposable.cleanup)
        self.repo = Path(disposable.name)
        self.git('init', '-q')
        self.requests = []
        self.expected = {}
        self.scope = patch.multiple(production, REPO=self.repo, git=self.fetching_git)
        self.scope.start()
        self.addCleanup(self.scope.stop)

    def git(self, *args):
        return subprocess.check_output(['git', '-C', str(self.repo), '-c', 'core.autocrlf=false',
                                        '-c', 'core.hooksPath=/dev/null', *args])

    def fetching_git(self, *args):
        if args[:2] == ('lfs', 'fetch'):
            for entry in args[2].removeprefix('--include=').split(','):
                key = entry.split('/')[-1]
                self.requests.append(key)
                cache = self.cache(key)
                cache.parent.mkdir(parents=True, exist_ok=True)
                cache.write_bytes(self.expected[key])
            return b''
        return self.git(*args)

    def cache(self, key):
        return self.repo / '.git' / 'lfs' / 'objects' / key[:2] / key[2:4] / key

    def add_object(self, content, fast=None, valid_pointer=True):
        key = hashlib.sha256(content).hexdigest()
        self.expected[key] = content
        pointer = self.repo / 'objects' / key
        pointer.parent.mkdir(exist_ok=True)
        pointer.write_bytes(('version https://git-lfs.github.com/spec/v1\noid sha256:{}\nsize {}\n'
                             .format(key, len(content) if valid_pointer else 0)).encode('ascii'))
        if fast is not None:
            blob = self.repo / 'fast-transfer-v1' / (key + '.gz')
            blob.parent.mkdir(exist_ok=True)
            blob.write_bytes(gzip.compress(fast))
        return key, {'file': 'public/' + key + '.txt', 'sha256': key, 'bytes': len(content)}

    def commit(self):
        self.git('add', 'objects')
        if (self.repo / 'fast-transfer-v1').exists():
            self.git('add', 'fast-transfer-v1')
        self.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Fixture')
        return self.git('rev-parse', 'HEAD').decode('ascii').strip()

    def test_seed_verified_regular_git_blob_and_reuse_without_lfs(self):
        content = b'load-bearing world data' * 400
        key, row = self.add_object(content, fast=content)
        revision = self.commit()
        paths, fallback, seeded, reused = production.fetch_missing(revision, {key: row})
        self.assertEqual((fallback, seeded, reused), ([], 1, 0))
        self.assertEqual(paths[key].read_bytes(), content)
        _, fallback, seeded, reused = production.fetch_missing(revision, {key: row})
        self.assertEqual((fallback, seeded, reused), ([], 0, 1))
        self.assertEqual(self.requests, [])

    def test_corrupt_optional_blob_and_old_pointer_fall_back(self):
        wrong, wrong_row = self.add_object(b'authentic' * 40, fast=b'different' * 40)
        legacy, legacy_row = self.add_object(b'legacy update only has Git LFS')
        paths, fallback, seeded, _ = production.fetch_missing(self.commit(), {wrong: wrong_row, legacy: legacy_row})
        self.assertEqual(fallback, [wrong, legacy])
        self.assertEqual(self.requests, fallback)
        self.assertEqual(seeded, 0)
        self.assertTrue(all(path.read_bytes() == self.expected[key] for key, path in paths.items()))

    def test_size_cap_keeps_normal_lfs_available(self):
        content = b'world' * 100
        key, row = self.add_object(content, fast=content)
        revision = self.commit()
        with patch.object(production, 'FAST_MAX_COMPRESSED', 1):
            _, fallback, seeded, _ = production.fetch_missing(revision, {key: row})
        self.assertEqual(fallback, [key])
        self.assertEqual(seeded, 0)

    def test_fast_blob_cannot_replace_required_lfs_pointer(self):
        content = b'asset' * 100
        key, row = self.add_object(content, fast=content, valid_pointer=False)
        with self.assertRaisesRegex(RuntimeError, 'LFS pointer'):
            production.fetch_missing(self.commit(), {key: row})
        self.assertFalse(self.cache(key).exists())
        self.assertEqual(self.requests, [])


if __name__ == '__main__':
    unittest.main()
