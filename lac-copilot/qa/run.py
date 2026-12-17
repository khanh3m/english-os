"""Read-only QA runner. Each suite runs in a separate process."""
import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def check(name, command, skip=False, timeout=240):
    start = time.monotonic()
    row = dict(name=name, status='SKIPPED' if skip else 'BLOCKED', ms=0)
    if skip:
        return row
    try:
        proc = subprocess.run(command, cwd=ROOT, text=True, capture_output=True, timeout=timeout)
        log = proc.stdout + proc.stderr
        if re.search(r"Cannot find module '(ajv|fake-indexeddb|jsdom|playwright)'", log):
            row['reason'] = 'Module unavailable; check installed dependencies'
        else:
            row['status'] = 'FAIL' if proc.returncode else 'PASS'
        if name=='release':
            row['verification']=proc.stdout.strip().splitlines()[:4]
            if proc.returncode==2:
                row['status']='BLOCKED'
        if '--test' in command:
            counts = {k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|skipped|todo|cancelled) (\d+)', log, re.M)}
            row.update(counts)
            if not counts.get('pass') and row['status']=='PASS':
                row['status']='SKIPPED' if counts.get('skipped') else 'FAIL'
        elif 'unittest' in command:
            match = re.search(r'Ran (\d+) tests?', log)
            if match:
                row['tests'] = int(match[1])
                if not row['tests']:
                    row['status']='FAIL'
        elif name in ('stress','privacy','dom-diff','performance') and (not proc.returncode or name=='stress' and proc.stdout):
            detail=json.loads(proc.stdout)
            if name=='stress' and proc.returncode==2:
                row['status']='BLOCKED'
            if name=='dom-diff':
                detail={'changes':len(detail['changes']), 'missing':sorted({c['key'] for c in detail['changes'] if c['type']=='missing-required'})}
                if 'exam.questionWrapper' not in detail['missing']:
                    row['status']='FAIL'
            if name=='privacy' and detail['status']=='REVIEW':
                row['status']='FAIL'
            row['detail']=detail
        elif name=='benchmark' and not proc.returncode:
            row['metrics']=json.loads(proc.stdout)
        if row['status'] in ('FAIL','BLOCKED'):
            row['rerun']=command
    except (OSError, subprocess.TimeoutExpired) as exc:
        row['reason']=type(exc).__name__
    except ValueError:
        row.update(status='FAIL', reason='Invalid tool output')
    row['ms']=round(1000*(time.monotonic()-start),1)
    return row


def suite(folder, pattern):
    return ['node','--test','--test-reporter=tap', *sorted(
        str(p.relative_to(ROOT)) for p in (ROOT/'tests'/folder).glob(pattern))]


def browser_check(mode, files):
    return json.loads(subprocess.check_output(
        ['node','qa/e2e-probe.js',mode,*files],cwd=ROOT,text=True,timeout=35))


def e2e(skip=False):
    start=time.monotonic()
    files=suite('e2e','*.test.js')[3:]
    row=dict(name='e2e',status='NOT TESTED',executed=0)
    try:
        if not files:
            row['reason']='No E2E files'
        else:
            row.update(browser_check('list',files))
            if skip or row['tests']==row['skipped']:
                row.update(status='SKIPPED', skipped=row['tests'])
            else:
                reason=browser_check('probe',[])['reason']
                if reason:
                    row.update(status='BLOCKED',reason=reason)
                else:
                    result=check('e2e',['node','--test','--test-reporter=tap',
                                         '--test-concurrency=1',*files],timeout=900)
                    count=row['tests']
                    row.update(result,inventory=count)
                    row['executed']=result.get('pass',0)+result.get('fail',0)
                    if row['status']=='PASS':
                        if result.get('tests')!=count or result.get('cancelled') or result.get('fail'):
                            row['status']='FAIL'
                        elif result.get('skipped') or result.get('todo'):
                            row['status']='SKIPPED'
                        elif result.get('pass')!=count:
                            row['status']='FAIL'
    except (OSError,subprocess.SubprocessError,ValueError,KeyError):
        row.update(status='BLOCKED',reason='Inventory or browser capability check unavailable')
    row['ms']=round((time.monotonic()-start)*1000,1)
    return row


def run(skip_benchmark=False, advanced=False, skip_e2e=False):
    start=time.monotonic()
    try:
        sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
        dirty=bool(subprocess.check_output(['git','status','--porcelain'],cwd=ROOT))
    except (OSError, subprocess.CalledProcessError):
        sha=dirty=None
    py=[sys.executable,'-B']
    jobs=[
        ('baseline',py+['qa/integrity.py','baseline']),
        ('release',py+['qa/integrity.py','release']),
        ('json',['node','qa/export.js','tests/fixtures/sample-import-39997781.json']),
        ('legacy',['node','qa/compat.js','data','tests/fixtures/legacy-v0.1.0-export.json']),
        ('unit',suite('unit','*.test.js')),
        ('dom',suite('dom','*.test.js')),
        ('regression',suite('codex','*.test.js')),
        ('python',py+['-m','unittest','discover','-s','tests/codex','-p','test_*.py']),
        ('security',suite('unit','securityStatic.test.js')),
        ('benchmark',['node','qa/benchmark.js'])]
    if advanced:
        jobs.extend([('stress',['node','qa/stress.js']),('privacy',['node','qa/privacy.js']),
                     ('dom-diff',['node','qa/dom.js'])])
        if not skip_benchmark:
            jobs.append(('performance',py+['qa/perf.py']))
    results=[]
    for name,command in jobs:
        if command[-1]=='--test-reporter=tap':
            results.append(dict(name=name,status='FAIL',ms=0,reason='No test files'))
        else:
            results.append(check(name,command,skip_benchmark and name=='benchmark'))
    results.append(e2e(skip_e2e))
    return dict(commit=sha,dirty=dirty,ms=round(1000*(time.monotonic()-start),1),results=results)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--skip-benchmark',action='store_true')
    parser.add_argument('--advanced',action='store_true')
    parser.add_argument('--skip-e2e',action='store_true')
    args=parser.parse_args()
    report=run(args.skip_benchmark,args.advanced,args.skip_e2e)
    print(json.dumps(report,indent=2))
    statuses={r['status'] for r in report['results']}
    sys.exit(1 if 'FAIL' in statuses else 2 if {'BLOCKED','NOT TESTED'} & statuses else 0)
