"""Read-only checks for the approved HTML and v0.1.1 releases."""
import argparse
import hashlib
import stat
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASELINE = ROOT.parent / 'english-os-v3.6-animated-lac.html'
SHA = '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89'
# Last implementation commit, before the pre-flight report.
REF = '3d5ebdc4ddfe110845cbd865f21fbbe791e456b9'
NAME = 'lac-copilot-v0.1.1'
DOCS = set('README.md INSTALL_GUIDE.md TEST_REPORT.md ACCEPTANCE_FIX_REPORT.md '
           'ARCHITECTURE.md DATA_SCHEMA.json CHANGELOG.md KNOWN_LIMITATIONS.md '
           'STUDY4_DOM_PROBE_V1.1.js'.split())


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def expected_files(kind):
    paths = git('ls-tree', '-r', '--name-only', '-z', REF, '.').decode().split('\0')
    return {p: git('show', f'{REF}:lac-copilot/{p}') for p in paths
            if p and not p.startswith('release/') and
            (kind == 'source' or p in DOCS or p.startswith(('extension/', 'docs/screenshots/')))}


def check_zip(path, prefix, expected):
    # No extraction. Bound each read by the size of its trusted Git counterpart.
    remaining = {prefix + '/' + p: b for p, b in expected.items()}
    issues = []
    seen = set()
    with zipfile.ZipFile(path) as archive:
        for entry in archive.infolist():
            name = entry.filename
            parts = name.rstrip('/').split('/')
            if (name in seen or parts[0] != prefix or '\\' in name or
                    any(p in ('', '.', '..') for p in parts) or
                    stat.S_ISLNK(entry.external_attr >> 16) or entry.flag_bits & 1):
                issues.append(f'unsafe or duplicate: {name!r}')
                continue
            seen.add(name)
            if entry.is_dir():
                continue
            data = remaining.pop(name, None)
            if data is None:
                issues.append(f'unexpected: {name!r}')
            elif entry.file_size != len(data) or archive.read(entry) != data:
                issues.append(f'changed: {name!r}')
    return issues + [f'missing: {name}' for name in sorted(remaining)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('mode', choices=['baseline', 'release', 'all'], nargs='?', default='all')
    mode = parser.parse_args().mode
    failed = False
    if mode != 'release':
        digest = hashlib.sha256(BASELINE.read_bytes()).hexdigest()
        failed = digest != SHA
        print('baseline', 'FAIL' if failed else 'PASS', digest)
    if mode != 'baseline':
        for kind in ('install', 'source'):
            path = ROOT / 'release' / f'{NAME}-{kind}.zip'
            expected = expected_files(kind)
            try:
                issues = check_zip(path, NAME + ('-source' if kind == 'source' else ''), expected)
            except (OSError, zipfile.BadZipFile, RuntimeError) as error:
                issues = [str(error)]
            failed |= bool(issues)
            print(kind, 'FAIL' if issues else 'PASS', len(expected), 'expected files')
            for issue in issues:
                print(issue)
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
