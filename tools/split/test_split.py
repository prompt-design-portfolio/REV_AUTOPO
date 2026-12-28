"""Run in this folder with: python3 -m unittest"""

import collections
import csv
import os
import random
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from split import share_out

HEAD = "Address,Zip,County,Score tier\n"


def homes(number, seed=0):
    pick = random.Random(seed)
    return ["%d Example Lane,00001,%s,%s\n" % (n, pick.choice(["North", "North", "South", "East"]),
                                              pick.choice("AABC")) for n in range(1, number + 1)]


class ShareOut(unittest.TestCase):
    def test_totals_are_exact_and_every_cell_is_within_one_of_its_fair_share(self):
        pick = random.Random(5)
        for trial in range(200):
            rows = [pick.randint(1, 30) for _ in range(pick.randint(1, 12))]
            total = sum(rows)
            cuts = sorted(pick.randint(0, total) for _ in range(3))
            sizes = [b - a for a, b in zip([0] + cuts, cuts + [total])]
            table = share_out(rows, sizes, random.Random(trial))
            self.assertEqual([sum(line) for line in table], rows)
            self.assertEqual([sum(column) for column in zip(*table)], sizes)
            for row, line in zip(rows, table):
                for size, got in zip(sizes, line):
                    self.assertLess(abs(got - row * size / total), 1)

    def test_rounding_is_fair_on_average(self):
        got = collections.Counter()
        for seed in range(3000):
            table = share_out([1, 1, 2], [1, 1, 2], random.Random(seed))
            for i, line in enumerate(table):
                for j, number in enumerate(line):
                    got[i, j] += number
        for (i, j), number in got.items():
            fair = [1, 1, 2][i] * [1, 1, 2][j] / 4
            self.assertAlmostEqual(number / 3000, fair, delta=0.05)


class Split(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.runs = 0

    def run_tool(self, text, sizes=(30, 30, 30), *more, out=None):
        self.runs += 1
        source = os.path.join(self.folder, "homes%d.csv" % self.runs)
        with open(source, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
        self.out = out or os.path.join(self.folder, "assignment%d.csv" % self.runs)
        result = subprocess.run(
            [sys.executable, os.path.join(HERE, "split.py"), source, "--out", self.out,
             "--card-only", str(sizes[0]), "--card-email", str(sizes[1]), "--no-contact", str(sizes[2])]
            + list(more), stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
        self.said = result.stdout + result.stderr
        self.assertNotIn("Traceback", self.said)
        if result.returncode:
            return None
        with open(self.out, encoding="utf-8-sig", newline="") as handle:
            return list(csv.DictReader(handle))

    def groups(self, rows):
        return {row["Address"]: row["Group"] for row in rows}

    def test_sizes_are_exact_and_the_rest_is_left_out(self):
        rows = self.run_tool(HEAD + "".join(homes(100)), (30, 25, 20))
        self.assertEqual(collections.Counter(self.groups(rows).values()),
                         {"card only": 30, "card plus email": 25, "no contact": 20, "not in pilot": 25})

    def test_same_answer_in_any_row_order(self):
        lines = homes(200)
        first = self.groups(self.run_tool(HEAD + "".join(lines)))
        for seed in range(3):
            random.Random(seed).shuffle(lines)
            self.assertEqual(first, self.groups(self.run_tool(HEAD + "".join(lines))))

    def test_another_seed_gives_another_answer(self):
        text = HEAD + "".join(homes(200))
        first = self.groups(self.run_tool(text, (60, 60, 60), "--seed", "1"))
        self.assertNotEqual(first, self.groups(self.run_tool(text, (60, 60, 60), "--seed", "2")))

    def test_known_answer_so_that_an_update_cannot_quietly_change_a_split(self):
        rows = self.run_tool(HEAD + "".join(homes(12)), (4, 4, 4), "--seed", "7")
        self.assertEqual("".join(row["Group"][5:6] or "?" for row in rows), KNOWN)

    def test_balanced_by_county_and_tier(self):
        rows = self.run_tool(HEAD + "".join(homes(600)), (200, 200, 200))
        cells = collections.Counter((r["County"], r["Score tier"], r["Group"]) for r in rows)
        for county in ("North", "South", "East"):
            for tier in "ABC":
                numbers = [cells[county, tier, g] for g in ("card only", "card plus email", "no contact")]
                self.assertLessEqual(max(numbers) - min(numbers), 1, (county, tier, numbers))

    def test_two_rows_for_one_address_stay_together(self):
        lines = homes(60)
        twins = [line.replace("Example Lane", "EXAMPLE LN.").replace("00001", "00001-1234")
                 for line in lines]
        rows = self.run_tool(HEAD + "".join(lines + twins), (20, 20, 20))
        self.assertEqual(len(rows), 120)
        together = collections.defaultdict(set)
        for row in rows:
            together[row["Address"].split()[0]].add(row["Group"])
        self.assertEqual({len(groups) for groups in together.values()}, {1})
        self.assertEqual(collections.Counter(next(iter(g)) for g in together.values()),
                         {"card only": 20, "card plus email": 20, "no contact": 20})

    def test_county_spelling_does_not_make_two_counties(self):
        rows = self.run_tool(HEAD + "1 Example Lane,00001,Example's County,A\n"
                             "2 Example Lane,00001,EXAMPLE\u2019S,A\n3 Example Lane,00001,Examples Co.,a\n",
                             (1, 1, 1))
        self.assertEqual(len(rows), 3)
        self.assertIn("1 county", self.said)

    def test_problems(self):
        good = "".join(homes(9))
        for text, sizes, words in (
                (HEAD + good, (5, 5, 5), "only 9"),
                (HEAD + good, (0, 0, 0), "at least"),
                (HEAD + good, (5, -1, 2), "size"),
                (HEAD + good + "10 Example Lane,00001,,A\n", (3, 3, 3), "row 11"),
                (HEAD + good + "10 Example Lane,00001,North,\n", (3, 3, 3), "row 11"),
                (HEAD + good + ",00001,North,A\n", (3, 3, 3), "row 11"),
                (HEAD + "1 Example Lane,00001,North,A\n1 Example Ln,00001,South,A\n", (1, 0, 0), "rows 2 and 3"),
                ("Address,Zip,County\n1 Example Lane,00001,North\n", (1, 0, 0), "tier"),
                ("Address,Zip,County,Tier,Group\n1 Example Lane,00001,North,A,x\n", (1, 0, 0), "Group")):
            with self.subTest(words):
                self.assertIsNone(self.run_tool(text, sizes))
                self.assertIn(words, self.said)
                self.assertFalse(os.path.exists(self.out))

    def test_never_replaces_a_different_split(self):
        text = HEAD + "".join(homes(100))
        self.run_tool(text)
        out = self.out
        self.assertTrue(self.run_tool(text, out=out))                        # the same again is fine
        self.assertIsNone(self.run_tool(text, (30, 30, 30), "--seed", "99", out=out))
        self.assertIn("already", self.said)

    def test_counts_homes_that_cannot_get_an_email(self):
        self.run_tool("Address,Zip,County,Score tier,Email\n1 Example Lane,00001,North,A,\n"
                      "2 Example Lane,00001,North,A,a@example.com\n", (0, 2, 0))
        self.assertIn("1 of the 2 homes in card plus email", self.said)

    def test_same_street_in_two_zips_is_pointed_out(self):
        self.run_tool("Address,City,Zip,County,Score tier\n1 Example Lane,Sampletown,00001,North,A\n"
                      "1 Example Lane,Sampletown,00002,North,A\n", (1, 1, 0))
        self.assertIn("rows 2 and 3", self.said)
        self.run_tool("Address,City,Zip,County,Score tier\n1 Example Lane,Sampletown,00001,North,A\n"
                      "1 Example Lane,Sampletown,,North,A\n", (1, 1, 0))
        self.assertIn("rows 2 and 3", self.said)

    def test_record_says_how_to_do_it_again(self):
        self.run_tool(HEAD + "".join(homes(100)), (30, 25, 20), "--seed", "41")
        with open(self.out[:-4] + "-record.txt", encoding="utf-8") as handle:
            record = handle.read()
        for words in ("41", "30", "25", "20", "North", "SHA-256"):
            self.assertIn(words, record)


KNOWN = "opnppnoonopn"

if __name__ == "__main__":
    unittest.main()
