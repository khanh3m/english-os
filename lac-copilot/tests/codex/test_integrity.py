import stat
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile, ZipInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'qa'))
from integrity import check_zip


class ArchiveTests(unittest.TestCase):
    def check(self, entries):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'test.zip'
            with ZipFile(path, 'w') as archive:
                for name, data in entries:
                    archive.writestr(name, data)
            return check_zip(path, 'pkg', {'file': b'approved'})

    def test_exact(self):
        self.assertEqual(self.check([('pkg/file', b'approved')]), [])

    def test_changed(self):
        self.assertIn('changed', self.check([('pkg/file', b'modified')])[0])

    def test_extra_and_missing(self):
        self.assertEqual(len(self.check([('pkg/extra', b'')])) , 2)

    def test_unsafe(self):
        link = ZipInfo('pkg/file')
        link.external_attr = stat.S_IFLNK << 16
        for name in [link, '../pkg/file', 'pkg/../file', '/pkg/file']:
            with self.subTest(name=name):
                self.assertIn('unsafe', self.check([(name, b'approved')])[0])


if __name__ == '__main__':
    unittest.main()
