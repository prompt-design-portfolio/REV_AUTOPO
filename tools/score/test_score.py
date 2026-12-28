"""Run in this folder with: python3 -m unittest"""

import csv
import os
import random
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SETTINGS = os.path.join(HERE, "score-settings.ini")

SIMPLE = """
[weights]
year built = 50
last sale date = 30
permit type = 20
[year built]
to 1959 = 60
1960 to 1989 = 100
1990 on = 0
unknown = 50
[years since last sale]
0 to 5 = 100
6 on = 0
unknown = 50
[permit type]
window = 0
roof = 80
other = 40
none = 50
[tiers]
A = 30
B = 30
C = 40
"""


class Score(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.out = os.path.join(self.folder, "scored.csv")
        self.settings = self.file("settings.ini", SIMPLE)

    def file(self, name, text):
        path = os.path.join(self.folder, name)
        with open(path, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
        return path

    def run_tool(self, text, *more, settings=None):
        homes = self.file("homes.csv", text)
        result = subprocess.run(
            [sys.executable, os.path.join(HERE, "score.py"), homes, "--out", self.out,
             "--settings", settings or self.settings, "--as-of", "2026-01-01"] + list(more),
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
        self.said = result.stdout + result.stderr
        self.assertNotIn("Traceback", self.said)
        if result.returncode:
            return None
        with open(self.out, encoding="utf-8-sig", newline="") as handle:
            return list(csv.DictReader(handle))

    def test_score_worked_out_by_hand(self):
        rows = self.run_tool(
            "Address,Zip,Year Built,Last Sale Date,Permit Type\n"
            "1 Example Lane,00001,1975,2024-06-01,Roof replacement\n"      # 50 + 30 + 16 = 96
            "2 Example Lane,00001,1950,6/1/2001,\n"                        # 30 + 0 + 10 = 40
            "3 Example Lane,00001,,,Window and roof\n"                     # 25 + 15 + 0 = 40
            "4 Example Lane,00001,2010,2020-12-31,Deck\n")                 # 0 + 30 + 8 = 38
        self.assertEqual({r["Address"]: r["Score"] for r in rows},
                         {"1 Example Lane": "96", "2 Example Lane": "40",
                          "3 Example Lane": "40", "4 Example Lane": "38"})
        self.assertEqual([r["Rank"] for r in rows], ["1", "2", "2", "4"])

    def test_nothing_else_changes_a_score(self):
        plain = ("Address,Zip,Year Built,Last Sale Date,Permit Type\n"
                 "1 Example Lane,00001,1975,2024-06-01,Roof\n2 Example Lane,00001,1950,,\n")
        before = self.run_tool(plain)
        after = self.run_tool(
            "Address,Zip,Neighborhood,Owner Name,Median Income,AssessedValue,Age,Year Built,"
            "Last Sale Date,Permit Type\n"
            "1 Example Lane,00001,North,Example Person,1,1,99,1975,2024-06-01,Roof\n"
            "2 Example Lane,99999,South,Other Person,999999,999999,20,1950,,\n")
        self.assertEqual([r["Score"] for r in before], [r["Score"] for r in after])
        line = [part for part in self.said.split("\n\n") if "never uses" in part][0]
        for name in ("Zip", "Neighborhood", "Owner Name", "Median Income", "AssessedValue", "Age"):
            self.assertIn(name, line)

    def test_says_that_the_offer_is_the_same_and_the_weights_are_a_guess(self):
        self.run_tool("Address,Zip,Year Built,Last Sale Date,Permit Type\n1 Example Lane,00001,1975,,\n")
        self.assertIn("starting guess", self.said)
        self.assertIn("same offer", self.said)

    def test_equal_scores_never_land_in_different_tiers_and_file_order_does_not_matter(self):
        lines = ["%d Example Lane,00001,%d,,\n" % (n, 1975 if n % 3 else 1950) for n in range(1, 61)]
        head = "Address,Zip,Year Built,Last Sale Date,Permit Type\n"
        first = self.run_tool(head + "".join(lines))
        by_score = {}
        for row in first:
            by_score.setdefault(row["Score"], set()).add(row["Score tier"])
        self.assertEqual([len(tiers) for tiers in by_score.values()], [1, 1])
        random.Random(1).shuffle(lines)
        self.assertEqual(first, self.run_tool(head + "".join(lines)))
        # among equal homes the order must not follow the street
        numbers = [int(row["Address"].split()[0]) for row in first if row["Rank"] == "1"]
        self.assertNotEqual(numbers, sorted(numbers))

    def test_two_rows_for_one_home_get_its_highest_score(self):
        rows = self.run_tool("Address,Zip,Year Built,Last Sale Date,Permit Type\n"
                             "1 Example Lane,00001,1975,,Window\n1 Example Ln,00001,1975,,Roof\n"
                             "2 Example Lane,00001,1975,,Roof\n")
        self.assertEqual(len(rows), 3)
        self.assertEqual({r["Score"] for r in rows}, {"81"})
        self.assertIn("more than one row", self.said)

    def test_bad_cells_name_the_row_and_make_nothing(self):
        head = "Address,Zip,Year Built,Last Sale Date,Permit Type\n1 Example Lane,00001,1975,,\n"
        for row, words in (("2 Example Lane,00001,about 1950,,", "row 3"),
                           ("2 Example Lane,00001,1975,soon,", "row 3"),
                           ("2 Example Lane,00001,2090,,", "row 3"),
                           ("2 Example Lane,00001,1975,2027-01-01,", "row 3"),
                           ("2 Example Lane,,1975,,", "row 3")):
            with self.subTest(row):
                self.assertIsNone(self.run_tool(head + row + "\n"))
                self.assertIn(words, self.said)
                self.assertFalse(os.path.exists(self.out))

    def test_its_own_list_is_never_written_over(self):
        self.out = os.path.join(self.folder, "homes.csv")
        self.assertIsNone(self.run_tool("Address,Zip,Year Built,Last Sale Date,Permit Type\n1 Example Lane,00001,,,\n"))
        self.assertIn("--out", self.said)

    def test_tier_shares_a_hair_under_100_still_give_every_home_a_tier(self):
        path = self.file("hair.ini", SIMPLE.replace("C = 40", "C = 39.991"))
        lines = "".join("%d Example Lane,00001,1975,,%s\n" % (n, "Window" if n == 15000 else "") for n in range(1, 15001))
        rows = self.run_tool("Address,Zip,Year Built,Last Sale Date,Permit Type\n" + lines, settings=path)
        self.assertEqual(rows[-1]["Score tier"], "C")

    def test_missing_column(self):
        self.assertIsNone(self.run_tool("Address,Zip,Year Built,Permit Type\n1 Example Lane,00001,1975,\n"))
        self.assertIn("last sale date", self.said)

    def test_settings_cannot_add_another_factor(self):
        homes = "Address,Zip,Year Built,Last Sale Date,Permit Type\n1 Example Lane,00001,1975,,\n"
        for old, new, words in (("permit type = 20\n", "permit type = 20\nzip = 10\n", "zip"),
                                ("[tiers]", "[income]\nhigh = 1\n[tiers]", "income"),
                                ("1960 to 1989", "1965 to 1989", "1960"),
                                ("1960 to 1989", "1955 to 1989", "1955"),
                                ("roof = 80", "roof = lots", "roof"),
                                ("C = 40", "C = 10", "100"),
                                ("permit type = 20", "permit type = -20", "permit type"),
                                ("unknown = 50\n[years", "[years", "unknown")):
            with self.subTest(new):
                path = self.file("bad.ini", SIMPLE.replace(old, new, 1))
                self.assertIsNone(self.run_tool(homes, settings=path))
                self.assertIn(words, self.said)

    def test_the_settings_in_this_folder_work_and_are_labelled(self):
        self.assertTrue(self.run_tool(
            "Address,Zip,Year Built,Last Sale Date,Permit Type\n1 Example Lane,00001,1975,,\n",
            settings=SETTINGS))
        with open(SETTINGS, encoding="utf-8") as handle:
            self.assertIn("STARTING GUESS", handle.read())

    def test_a_file_that_was_already_scored(self):
        self.assertIsNone(self.run_tool(
            "Address,Zip,Year Built,Last Sale Date,Permit Type,Score\n1 Example Lane,00001,1975,,,5\n"))
        self.assertIn("Score", self.said)


if __name__ == "__main__":
    unittest.main()
