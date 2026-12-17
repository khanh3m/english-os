"""Read-only checks for the approved HTML and versioned releases."""
import argparse
import hashlib
import stat
import json
import re
import subprocess
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASELINE = ROOT.parent / 'english-os-v3.6-animated-lac.html'
SHA = '6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89'
def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def target(version=None, source=None):
    current = json.loads((ROOT/'extension/manifest.json').read_text())['version']
    version = current if version is None else version
    if not re.fullmatch(r'[0-9]+[.][0-9]+[.][0-9]+', version) or version != current:
        raise ValueError('target differs from checkout manifest')
    name = 'lac-copilot-v' + version
    if source is None:
        refs = {git('log','-1','--format=%H','HEAD','--',f'release/{name}-{kind}.zip').decode().strip()
                for kind in ('install','source')}
        if len(refs)!=1:
            raise ValueError('ambiguous release source')
        source = refs.pop()
    if not re.fullmatch('[0-9a-f]{40}',source):
        raise ValueError('full source SHA required')
    for path in ('extension/manifest.json','package.json'):
        if json.loads(git('show',f'{source}:lac-copilot/{path}'))['version']!=version:
            raise ValueError('source version mismatch')
    if git('diff','--name-only',source,'--','extension','DATA_SCHEMA.json','package.json','package-lock.json'):
        raise ValueError('source differs from checked out implementation')
    return name,source


def expected_files(kind,source):
    def content(p):
        return git('show',f'{source}:lac-copilot/{p}')
    paths = set(git('ls-tree','-r','--name-only','-z',source,'.').decode().split(chr(0)))
    paths.discard('')
    if kind=='install':
        recipe=content('tools/package.js').decode()
        block=re.search(r'const INSTALL_DOCS\s*=\s*\[(.*?)\];',recipe,re.S)
        if not block:
            raise ValueError('unknown packaging recipe')
        docs=set(re.findall(r"""['"]([A-Za-z0-9_.-]+)['"]""",block[1]))
        if not docs or not docs <= paths:
            raise ValueError('invalid document list')
        paths=docs | {p for p in paths if p.startswith(('extension/','docs/screenshots/'))}
    return {p:content(p) for p in paths if not p.startswith('release/')}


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
    parser.add_argument('--version')
    parser.add_argument('--source')
    args=parser.parse_args()
    mode=args.mode
    failed = False
    if mode != 'release':
        digest = hashlib.sha256(BASELINE.read_bytes()).hexdigest()
        failed = digest != SHA
        print('baseline', 'FAIL' if failed else 'PASS', digest)
    if mode != 'baseline':
        NAME,source=target(args.version,args.source)
        print('target',NAME,source)
        for kind in ('install', 'source'):
            path = ROOT / 'release' / f'{NAME}-{kind}.zip'
            expected = expected_files(kind,source)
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
    try:
        raise SystemExit(main())
    except (OSError,ValueError,KeyError,subprocess.CalledProcessError) as error:
        print('BLOCKED',type(error).__name__)
        raise SystemExit(2)
