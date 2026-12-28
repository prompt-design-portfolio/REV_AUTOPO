"""Run in this folder with: python3 -m unittest"""

import os
import subprocess
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from power import homes_needed


class Formula(unittest.TestCase):
    def test_published_example(self):
        # The example in the manual of R's power.prop.test: 50% against 75% with 90% power, n = 76.7
        self.assertAlmostEqual(homes_needed(0.50, 0.75, power=0.90, exact=True), 76.7, delta=0.05)

    def test_figures_the_pilot_was_planned_on(self):
        for one, two, expected in ((1.5, 0.3, 970), (1.5, 1.86, 20000), (1.5, 2.0, 10800)):
            with self.subTest(two):
                self.assertAlmostEqual(homes_needed(one / 100, two / 100), expected, delta=expected * 0.005)

    def test_the_three_figures_to_the_home(self):
        self.assertEqual([homes_needed(a, b) for a, b in ((.003, .015), (.015, .0186), (.015, .02))],
                         [972, 20006, 10795])

    def test_order_does_not_matter(self):
        self.assertEqual(homes_needed(0.015, 0.003), homes_needed(0.003, 0.015))

    def test_more_certainty_needs_more_homes(self):
        self.assertGreater(homes_needed(0.015, 0.003, power=0.9), homes_needed(0.015, 0.003))
        self.assertGreater(homes_needed(0.015, 0.003, confidence=0.99), homes_needed(0.015, 0.003))


class Tool(unittest.TestCase):
    def run_tool(self, *arguments):
        result = subprocess.run([sys.executable, os.path.join(HERE, "power.py")] + list(arguments),
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
        self.said = result.stdout + result.stderr
        self.assertNotIn("Traceback", self.said)
        return result.returncode == 0

    def test_three_groups(self):
        self.assertTrue(self.run_tool("--no-contact", "0.3", "--card-only", "1.5%", "--card-email", "1.86"))
        for words in ("972", "20,0", "80% power", "95% confidence", "two-sided"):
            self.assertIn(words, self.said)

    def test_two_groups(self):
        self.assertTrue(self.run_tool("--no-contact", "0.3", "--card-only", "1.5"))
        self.assertNotIn("card plus email", self.said)

    def test_problems(self):
        for arguments, words in ((("--card-only", "1.5"), "two"),
                                 (("--card-only", "1.5", "--no-contact", "1.5"), "same"),
                                 (("--card-only", "150", "--no-contact", "1.5"), "150"),
                                 (("--card-only", "x", "--no-contact", "1.5"), "x"),
                                 (("--card-only", "1", "--no-contact", "0"), "0"),
                                 (("--card-only", "1", "--no-contact", "2", "--power", "100"), "100")):
            with self.subTest(arguments):
                self.assertFalse(self.run_tool(*arguments))
                self.assertIn(words, self.said)

    def test_a_fraction_typed_by_mistake(self):
        self.assertTrue(self.run_tool("--card-only", "0.015", "--no-contact", "0.003"))
        self.assertIn("type 1.5", self.said)


if __name__ == "__main__":
    unittest.main()
