import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'qa'))
import run


class RunnerTests(unittest.TestCase):
    def test_statuses(self):
        for code,status in [(0,'PASS'), (1,'FAIL')]:
            row=run.check('subprocess',[sys.executable,'-c',f'raise SystemExit({code})'])
            self.assertEqual(row['status'],status)
            self.assertGreater(row['ms'],0)
        self.assertEqual(run.check('absent',['nonexistent-qa-program'])['status'],'BLOCKED')
        self.assertEqual(run.check('opt',[],True)['status'],'SKIPPED')

    def test_timeout(self):
        row=run.check('timeout',[sys.executable,'-c','import time; time.sleep(5)'],timeout=.02)
        self.assertEqual(row['status'],'BLOCKED')

    def test_advanced(self):
        with patch.object(run,'check',side_effect=lambda name,*a:dict(name=name)):
            names=[r['name'] for r in run.run(advanced=True,skip_e2e=True)['results']]
        self.assertTrue({'privacy','stress','performance','dom-diff'}.issubset(names))

    def test_plan(self):
        with patch.object(run,'check',side_effect=lambda name,*a:dict(name=name)):
            with patch.object(run,'browser_check',side_effect=[{'tests':17,'skipped':0},{'reason':'unavailable'}]):
                result=run.run()
        self.assertEqual(result['results'][-1]['status'],'BLOCKED')
        self.assertEqual(result['results'][-1]['tests'],17)
        self.assertEqual(len(result['results']),11)
        self.assertRegex(result['commit'],r'^[0-9a-f]{40}$')
