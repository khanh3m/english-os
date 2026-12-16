import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'qa'))
from perf import compare, markdown, snapshot


def sample(v=1):
    return dict(commit='synthetic',environment={'node':'test'},
                runs=[{'a.medianMs':v,'a.opsSec':100/v} for _ in range(5)])


class PerfTests(unittest.TestCase):
    def test_signal(self):
        r=compare(sample(),sample(2))
        self.assertTrue(all(m['state']=='REGRESSION_SIGNAL' for m in r['metrics']))
        self.assertIn('opsSec',markdown(r))
        self.assertEqual(compare(sample(),sample(1.2),30)['status'],'PASS')

    def test_noise(self):
        b=sample()
        b['runs'][0]['a.medianMs']=10
        self.assertEqual(compare(sample(),b)['metrics'][0]['state'],'ANOMALY')
        b['runs'].pop()
        self.assertEqual(compare(sample(),b)['status'],'BLOCKED')

    def test_environment(self):
        b=sample()
        b['environment']['node']='other'
        self.assertEqual(compare(sample(),b)['status'],'BLOCKED')
        with self.assertRaises(ValueError):
            compare(sample(),sample(),-1)
        with self.assertRaises(ValueError):
            snapshot(1)


if __name__=='__main__':
    unittest.main()
