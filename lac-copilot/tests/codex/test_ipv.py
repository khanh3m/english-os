import sys
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'qa'))
import run
import integrity


class TargetTests(unittest.TestCase):
    def test_current_source(self):
        name,source=integrity.target()
        self.assertEqual(len(source),40)
        self.assertIn('extension/manifest.json',integrity.expected_files('install',source))
        self.assertTrue((integrity.ROOT/'release'/f'{name}-source.zip').is_file())

    def test_wrong_target(self):
        with self.assertRaises(ValueError):
            integrity.target(version='999.0.0')
        with self.assertRaises(ValueError):
            integrity.target(source='HEAD')

    def test_ambiguous_sources(self):
        with patch.object(integrity,'git',side_effect=[b'a'*40,b'b'*40]):
            with self.assertRaises(ValueError):
                integrity.target()

    def test_browser_states(self):
        with patch.object(run,'suite',return_value=['node','--test','--test-reporter=tap']):
            self.assertEqual(run.e2e()['status'],'NOT TESTED')
        with patch.object(run,'browser_check',return_value={'tests':3,'skipped':0}):
            self.assertEqual(run.e2e(True)['status'],'SKIPPED')

    def test_browser_counts(self):
        for expected,result in [
            ('FAIL',{'status':'PASS','tests':1,'pass':1}),
            ('FAIL',{'status':'FAIL','tests':3,'pass':2,'fail':1}),
            ('SKIPPED',{'status':'PASS','tests':3,'pass':2,'skipped':1}),
            ('PASS',{'status':'PASS','tests':3,'pass':3})]:
            with patch.object(run,'browser_check',side_effect=[{'tests':3,'skipped':0},{'reason':None}]), patch.object(run,'check',return_value=result):
                self.assertEqual(run.e2e()['status'],expected)

    def test_target_manifest_corruption(self):
        import tempfile
        import zipfile
        prefix,source=integrity.target()
        expected=integrity.expected_files('install',source)
        key='extension/manifest.json'
        with tempfile.TemporaryDirectory() as tmp:
            archive=Path(tmp)/'install.zip'
            for change in ('clean','missing','changed'):
                with self.subTest(change=change), zipfile.ZipFile(archive,'w') as z:
                    for name,data in expected.items():
                        if name==key:
                            if change=='missing':
                                continue
                            if change=='changed':
                                data+=b'!'
                        z.writestr(prefix+'/'+name,data)
                issues=integrity.check_zip(archive,prefix,expected)
                self.assertEqual(len(issues),0 if change=='clean' else 1)
                if issues:
                    self.assertIn(key,issues[0])
