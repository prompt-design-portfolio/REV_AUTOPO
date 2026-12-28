"""Run in this folder with: python3 -m unittest

Runs the walkthrough at the top of tools/README.md word for word, in a copy of the tools."""

import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import unittest

TOOLS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


class Messages(unittest.TestCase):
    def test_a_mistyped_command_shows_one_that_works(self):
        for tool in ("score/score.py", "split/split.py", "gift-qr/make-cards.py", "gift-qr/make-qr.py",
                     "matchback/matchback.py"):
            with self.subTest(tool):
                done = subprocess.run([sys.executable, os.path.join(TOOLS, *tool.split("/"))], stdout=subprocess.PIPE,
                                      stderr=subprocess.STDOUT, universal_newlines=True)
                self.assertNotEqual(done.returncode, 0)
                self.assertIn("A command that works", done.stdout)
                self.assertIn("python3 " + tool.split("/")[1], done.stdout)

    def test_a_file_that_is_not_there(self):
        done = subprocess.run([sys.executable, os.path.join(TOOLS, "score", "score.py"), "nothing.csv"],
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True)
        self.assertIn("no file nothing.csv", done.stdout)
        self.assertIn(os.getcwd(), done.stdout)


class Walkthrough(unittest.TestCase):
    def test_every_command_works_and_gives_the_numbers_in_the_text(self):
        with tempfile.TemporaryDirectory() as folder:
            copy = os.path.join(folder, "tools")
            shutil.copytree(TOOLS, copy, ignore=shutil.ignore_patterns("out*", "__pycache__", "code-book.csv"))
            with open(os.path.join(copy, "README.md"), encoding="utf-8") as handle:
                text = handle.read().split("## From a list of homes to a result")[1].split("\n## ")[0]
            commands = re.findall(r"^```\n(python3 .+)\n```$", text, re.M)
            self.assertEqual([shlex.split(c)[1].split("/")[0] for c in commands],
                             ["power", "score", "split", "gift-qr", "matchback"])
            said = []
            for command in commands:
                done = subprocess.run([sys.executable] + shlex.split(command)[1:], cwd=copy, stdout=subprocess.PIPE,
                                      stderr=subprocess.STDOUT, universal_newlines=True)
                self.assertEqual(done.returncode, 0, done.stdout)
                said.append(done.stdout)
            self.assertIn("972", said[0])
            self.assertIn("150 cards", said[3])
            self.assertEqual(len(os.listdir(os.path.join(copy, "gift-qr", "out-cards", "qr"))), 150)
            words = " ".join(text.split())
            self.assertIn("14 of 75 card only homes responded, 19 of 75 with an email too, and 4 of 75", words)
            for group, homes in (("card only", 14), ("card plus email", 19), ("no contact", 4)):
                self.assertRegex(said[4], r"RESPONSE [^K]*%s +%d of 75 " % (group, homes))
            for file in ("score/out/scored.csv", "split/out/code-book.csv", "matchback/out/report.txt"):
                self.assertTrue(os.path.exists(os.path.join(copy, *file.split("/"))), file)


if __name__ == "__main__":
    unittest.main()
