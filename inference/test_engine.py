import unittest
from engine import rules, LABELS
class DemoTests(unittest.TestCase):
    def test_all_explicit_combinations(self):
        for p,c in LABELS:
            result=rules(f"{p} administrative priority, {c} work.")
            self.assertEqual((result['priority'],result['category']),(p,c))
            self.assertFalse(result['flagged'])
    def test_unknowns_and_conflicts(self):
        for text in ["hello", "urgent critical results", "routine records scheduling", "nonurgent results"]:
            self.assertTrue(rules(text)['flagged'])
            self.assertIsNone(rules(text)['priority'])
