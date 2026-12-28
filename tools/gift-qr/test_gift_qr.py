"""Run in this folder with: python3 -m unittest"""

import csv
import hashlib
import os
import re
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
HOMES = "Address,Zip,Note\n1 Example Lane,00001,a\n2 Example Lane,00001,b\n3 Example Lane,00001,c\n"
LINK = "https://example.com/"


class Base(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.out = os.path.join(self.folder, "out")
        self.book = os.path.join(self.folder, "code-book.csv")

    def run_script(self, name, *arguments):
        result = subprocess.run([sys.executable, os.path.join(HERE, name)] + list(arguments),
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, universal_newlines=True)
        self.said = result.stdout + result.stderr
        self.assertNotIn("Traceback", self.said)
        return result.returncode == 0

    def cards(self, text=HOMES, *more, link=LINK, name="homes.csv"):
        path = os.path.join(self.folder, name)
        with open(path, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)
        if not self.run_script("make-cards.py", link, path, "--out", self.out, *more):
            return None
        return self.table(os.path.join(self.out, "cards.csv"))

    def table(self, path):
        with open(path, encoding="utf-8-sig", newline="") as handle:
            return list(csv.DictReader(handle))


class OneCode(Base):
    def test_the_one_command_in_the_readme_still_makes_the_same_file(self):
        # This exact file was read back with two independent QR readers.
        path = os.path.join(self.folder, "qr-test.svg")
        self.assertTrue(self.run_script("make-qr.py", "https://example.com/gift/", "--one", "TEST",
                                        "--file", path))
        with open(path, "rb") as handle:
            self.assertEqual(hashlib.sha256(handle.read()).hexdigest(), ONE)
        self.assertIn("https://example.com/gift/?c=TEST", self.said)

    def test_a_list_of_codes_still_works(self):
        path = os.path.join(self.folder, "codes.txt")
        with open(path, "w") as handle:
            handle.write("K7M2QX\nP4T9BD\n")
        self.assertTrue(self.run_script("make-qr.py", LINK, path, "--out", self.out))
        self.assertEqual(sorted(os.listdir(self.out)), ["qr-K7M2QX.svg", "qr-P4T9BD.svg"])


class Cards(Base):
    def test_codes_links_and_files(self):
        rows = self.cards(HOMES, "--drop", "drop1", "--version", "b")
        self.assertEqual([row["Note"] for row in rows], ["a", "b", "c"])
        self.assertEqual(len({row["Code"] for row in rows}), 3)
        for row in rows:
            self.assertRegex(row["Code"], r"\A[CDFHJKMNPQRTVWXY][CDFHJKMNPQRTVWXY34679]{9}\Z")
            self.assertEqual(row["Card link"], LINK + "?c=%s&ch=mail&d=drop1&v=b" % row["Code"])
            self.assertEqual(row["Email link"], LINK + "?c=%s&ch=email&d=drop1&v=b" % row["Code"])
            with open(os.path.join(self.out, "qr", row["QR file"]), encoding="utf-8") as handle:
                title = re.search("<title>(.*)</title>", handle.read()).group(1)
            self.assertEqual(title.replace("&amp;", "&"), row["Card link"])
        self.assertEqual(len(os.listdir(os.path.join(self.out, "qr"))), 3)

    def test_drop_and_version_are_left_out_when_not_used(self):
        row = self.cards()[0]
        self.assertEqual(row["Card link"], LINK + "?c=%s&ch=mail" % row["Code"])

    def test_same_codes_again_in_any_order_and_with_new_homes(self):
        first = {row["Address"]: row["Code"] for row in self.cards()}
        again = self.cards("Address,Zip\n4 Example Lane,00001\n3 EXAMPLE LN.,00001-1234\n"
                           "2 Example Lane,00001\n1 Example Lane,00001\n", "--drop", "drop2")
        self.assertEqual([row["Code"] for row in again[1:]],
                         [first["%d Example Lane" % n] for n in (3, 2, 1)])
        self.assertNotIn(again[0]["Code"], first.values())
        self.assertEqual(len(self.table(self.book)), 4)
        self.assertIn("3 QR files took the place", self.said)

    def test_codes_do_not_come_from_the_address(self):
        first = [row["Code"] for row in self.cards()]
        os.remove(self.book)
        os.remove(os.path.join(self.out, "cards.csv"))
        second = [row["Code"] for row in self.cards()]
        self.assertFalse(set(first) & set(second))

    def test_a_lost_code_book_is_not_quietly_replaced(self):
        self.cards()
        os.remove(self.book)
        self.assertIsNone(self.cards())
        self.assertIn("code book", self.said)

    def test_two_rows_for_one_home_make_one_card(self):
        rows = self.cards(HOMES + "1 Example Ln.,00001,d\n")
        self.assertEqual(len(rows), 3)
        self.assertIn("rows 2 and 5", self.said)

    def test_only_the_card_groups_get_anything(self):
        rows = self.cards("Address,Zip,Group\n1 Example Lane,00001,card only\n"
                          "2 Example Lane,00001,card plus email\n3 Example Lane,00001,no contact\n"
                          "4 Example Lane,00001,not in pilot\n")
        self.assertEqual([row["Address"] for row in rows], ["1 Example Lane", "2 Example Lane"])
        self.assertEqual([bool(row["Email link"]) for row in rows], [False, True])
        self.assertEqual(len(os.listdir(os.path.join(self.out, "qr"))), 2)
        self.assertEqual(len(self.table(self.book)), 2)

    def test_problems_make_nothing(self):
        for text, more, link, words in (
                (HOMES + ",00001,x\n", (), LINK, "row 5"),
                (HOMES + "4 Example Lane,,x\n", (), LINK, "row 5"),
                (HOMES, ("--drop", "drop 1"), LINK, "drop"),
                (HOMES, ("--version", "b&c=1"), LINK, "version"),
                (HOMES, (), "http://example.com/", "https"),
                (HOMES, (), "https://example.com/?ch=mail", "ch="),
                (HOMES, (), "https://example.com/?v=b", "v="),
                (HOMES, (), "https://example.com/" + "x" * 250, "shorter"),
                ("Address,Zip,Code\n1 Example Lane,00001,X\n", (), LINK, "Code"),
                ("Address,Zip,Group\n1 Example Lane,00001,cards\n", (), LINK, "row 2"),
                ("Address,Zip,Group\n1 Example Lane,00001,no contact\n", (), LINK, "no home")):
            with self.subTest(words):
                self.assertIsNone(self.cards(text, *more, link=link))
                self.assertIn(words, self.said)
                self.assertFalse(os.path.exists(self.out) or os.path.exists(self.book))

    def test_a_damaged_code_book_stops(self):
        for text, words in (("Code,Address,Zip\nAA,1 Example Lane,00001\naa,2 Example Lane,00001\n", "rows 2 and 3"),
                            ("Code,Address,Zip\nAA,1 Example Lane,00001\nBB,1 Example Ln,00001\n", "rows 2 and 3"),
                            ("Code,Address,Zip\ntest,1 Example Lane,00001\n", "row 2"),
                            ("Code,Address,Zip\nA A,1 Example Lane,00001\n", "row 2")):
            with self.subTest(text):
                with open(self.book, "w") as handle:
                    handle.write(text)
                self.assertIsNone(self.cards())
                self.assertIn(words, self.said)

    def test_leftover_qr_files_are_pointed_out(self):
        self.cards()
        self.cards("Address,Zip\n1 Example Lane,00001\n")
        self.assertIn("2 QR files from an earlier run", self.said)


ONE = "3965cb58eed3edfdc0a0ba73715a52848bf9fe985b015e7e1b1356754663bf57"

if __name__ == "__main__":
    unittest.main()
