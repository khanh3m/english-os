"""Compare independent runs of the WP01 benchmark."""
import argparse
import hashlib
import json
import math
import os
import platform
import statistics
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def snapshot(n=7):
    if not 5 <= n <= 30:
        raise ValueError('use 5–30 runs')
    def cmd(*args):
        return subprocess.check_output(args, cwd=ROOT, text=True, timeout=30).strip()
    def limit(name):
        p = Path('/sys/fs/cgroup') / name
        return p.read_text().strip() if p.is_file() else None
    env = dict(os=platform.platform(), cpu=platform.processor(), cores=os.cpu_count(),
               cpuLimit=limit('cpu.max'), memoryLimit=limit('memory.max'),
               flags=hashlib.sha256(os.getenv('NODE_OPTIONS','').encode()).hexdigest(),
               workload=hashlib.sha256(b''.join((ROOT/p).read_bytes() for p in
                ('qa/benchmark.js','tests/fixtures/sample-import-39997781.json','package-lock.json'))).hexdigest())
    if Path('/proc/cpuinfo').exists():
        env['cpu']=next((s.split(':')[-1].strip() for s in Path('/proc/cpuinfo').read_text().splitlines()
                         if s.startswith('model name')),env['cpu'])
    report=dict(commit=cmd('git','rev-parse','HEAD'),dirty=bool(cmd('git','status','--porcelain')),
                environment=env,runs=[])
    for _ in range(n):
        start=time.monotonic()
        b=json.loads(cmd('node','qa/benchmark.js'))
        env.update({k:b[k] for k in ('node','arch','samples','warmup')})
        row={'executionMs':(time.monotonic()-start)*1000,'peakRSSMiB':b['peakRSSMiB']}
        for r in b['results']:
            for key in ('medianMs','p95Ms'):
                row[r['name']+'.'+key]=r[key]
            row[r['name']+'.opsSec']=1000/r['medianMs']
        report['runs'].append(row)
    return report


def compare(a,b,threshold=25):
    if not 0 < threshold <= 1000:
        raise ValueError('invalid threshold')
    if not a['environment'] or a['environment']!=b['environment']:
        return dict(status='BLOCKED',reason='environment/workload mismatch')
    x,y=a['runs'],b['runs']
    if min(len(x),len(y))<5 or not x[0] or any(r.keys()!=x[0].keys() for r in x+y):
        return dict(status='BLOCKED',reason='insufficient runs or unmatched metrics')
    rows=[]
    for key in x[0]:
        old,new=([r[key] for r in group] for group in (x,y))
        if any(not math.isfinite(v) or v<=0 for v in old+new):
            raise ValueError('invalid measurement')
        left,right=map(statistics.median,(old,new))
        change=100*(right/left-1)
        reverse=key.endswith('.opsSec')
        noisy=any(max(abs(v/m-1) for v in values)>.5 for m,values in ((left,old),(right,new)))
        separated=max(new)<min(old) if reverse else min(new)>max(old)
        slower=(-change if reverse else change)>threshold
        state='ANOMALY' if noisy else 'REGRESSION_SIGNAL' if slower and separated else 'INCONCLUSIVE' if slower else 'OK'
        rows.append(dict(metric=key,before=left,after=right,deltaPct=round(change,2),state=state))
    return dict(status='REVIEW' if any(r['state']!='OK' for r in rows) else 'PASS',
                commits=[a['commit'],b['commit']],threshold=threshold,metrics=rows)


def markdown(report):
    lines=['# Benchmark — '+report['status'],report.get('reason',' → '.join(report.get('commits',[]))),
           '', '|Metric|Before|After|Δ %|Assessment|','|---|---:|---:|---:|---|']
    for r in report.get('metrics',[]):
        lines.append('|{metric}|{before:.4f}|{after:.4f}|{deltaPct}|{state}|'.format(**r))
    return '\n'.join(lines)


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('files',nargs='*',type=Path)
    p.add_argument('--threshold',type=float,default=25)
    p.add_argument('--markdown',action='store_true')
    args=p.parse_args()
    try:
        if len(args.files)==2:
            result=compare(*(json.loads(f.read_text()) for f in args.files),args.threshold)
        elif not args.files and not args.markdown:
            result=snapshot()
        else:
            p.error('provide two snapshots to compare')
        print(markdown(result) if args.markdown else json.dumps(result,indent=2))
        if result.get('status')=='BLOCKED':
            raise SystemExit(2)
    except (OSError,ValueError,TypeError,KeyError,AttributeError,ArithmeticError,subprocess.SubprocessError):
        p.error('invalid snapshot or benchmark unavailable')
