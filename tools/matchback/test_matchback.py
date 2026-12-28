"""Run in this folder with: python3 -m unittest"""

import csv
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from matchback import difference, page_day, reading, wilson


class PublishedValues(unittest.TestCase):
    """Worked examples from two papers by R. G. Newcombe, Statistics in Medicine 17, 1998.

    The same figures come out of an independent statistics package (statsmodels).
    """

    def close(self, got, expected):
        for a, b in zip(got, expected):
            self.assertAlmostEqual(a, b, delta=0.00006)

    def test_one_rate(self):                                  # pages 857-872, Wilson score method
        for hits, homes, low, high in ((81, 263, .2553, .3662), (15, 148, .0624, .1605),
                                       (0, 20, 0, .1611), (1, 29, .0061, .1718)):
            self.close(wilson(hits, homes), (low, high))

    def test_difference_between_two_rates(self):              # pages 873-890, method 10
        for a, m, b, n, low, high in ((56, 70, 48, 80, .0524, .3339), (9, 10, 3, 10, .1705, .8090),
                                      (6, 7, 2, 7, .0582, .8062), (5, 56, 0, 29, -.0381, .1926),
                                      (0, 10, 0, 20, -.1611, .2775), (0, 10, 0, 10, -.2775, .2775),
                                      (10, 10, 0, 20, .6791, 1), (10, 10, 0, 10, .6075, 1)):
            with self.subTest((a, m, b, n)):
                self.close(difference(a, m, b, n), (low, high))


class Reading(unittest.TestCase):
    def test_says_when_the_range_includes_zero(self):
        self.assertIn("includes zero", reading(12, 1000, 10, 1000))
        self.assertIn("could be luck", reading(12, 1000, 10, 1000))

    def test_says_when_a_difference_is_clear(self):
        self.assertIn("Higher", reading(40, 1000, 5, 1000))
        self.assertIn("Lower", reading(5, 1000, 40, 1000))

    def test_says_when_a_count_is_too_small(self):
        self.assertIn("Too few", reading(8, 1000, 0, 1000))
        self.assertIn("Too few", reading(1, 100, 1, 100))
        self.assertIn("includes zero", reading(1, 100, 1, 100))


ASSIGNMENT = "Address,City,State,Zip,Group\n" + "".join(
    "%d Example Lane,Sampletown,MD,00001,%s\n" % (n, group)
    for n, group in enumerate(["card only"] * 10 + ["card plus email"] * 10 + ["no contact"] * 10
                              + ["not in pilot"] * 2, 1))
CODES = "Code,Address,Zip\n" + "".join("CODE%d,%d Example Lane,00001\n" % (n, n) for n in range(1, 21))


class Tool(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.out = os.path.join(self.folder, "out")

    def table(self, name):
        with open(os.path.join(self.out, name), encoding="utf-8-sig", newline="") as handle:
            return list(csv.DictReader(handle))

    def run_tool(self, *more, **files):
        files.setdefault("assignment", ASSIGNMENT)
        files.setdefault("codes", CODES)
        arguments = [sys.executable, os.path.join(HERE, "matchback.py"), "--out", self.out] + list(more)
        for name, text in files.items():
            if text is None:
                continue
            path = os.path.join(self.folder, name + ".csv")
            with open(path, "w", encoding="utf-8", newline="") as handle:
                handle.write(text)
            arguments += ["--" + name, path]
        result = subprocess.run(arguments, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                universal_newlines=True)
        self.said = result.stdout + result.stderr
        self.assertNotIn("Traceback", self.said)
        if result.returncode:
            self.assertFalse(os.path.exists(self.out))
            return None
        return {(row["Measure"], row["Group"]): row for row in self.table("results.csv")}

    def reasons(self):
        return {(row["File"], row["Row"]): row["What to know"] for row in self.table("rows-to-check.csv")}

    def test_by_code_then_by_address(self):
        found = self.run_tool(leads="Code,Address,City,Zip\n"
                                    "code1,,,\n"                               # code, in small letters
                                    ",2 EXAMPLE LN.,,00001-1234\n"             # address and ZIP
                                    ",3 Example Lane,sampletown,\n"            # address and city
                                    ",\"4 Example Lane, Sampletown, MD 00001\",,\n"   # all in one cell
                                    "ZZZ,11 Example Lane,,00001\n")            # wrong code, right address
        self.assertEqual(found["Response", "card only"]["Count"], "4")
        self.assertEqual(found["Response", "card plus email"]["Count"], "1")
        self.assertEqual(found["Response", "no contact"]["Count"], "0")
        self.assertEqual(found["Response", "card only"]["Homes"], "10")
        self.assertIn("ZZZ", self.reasons()["leads.csv", "6"])

    def test_scan_and_call_is_one_response(self):
        found = self.run_tool(leads="Code,Address,Zip,Source\nCODE1,,,web\n,1 Example Ln,00001,phone\n"
                                    "CODE1,,,web\n")
        self.assertEqual(found["Response", "card only"]["Count"], "1")
        self.assertIn("2 more rows for homes already counted", self.said)

    def test_no_contact_homes_that_respond_count_in_their_group(self):
        found = self.run_tool(leads="Code,Address,Zip\n,21 Example Lane,00001\n")
        self.assertEqual(found["Response", "no contact"]["Count"], "1")

    def test_every_row_is_accounted_for(self):
        self.run_tool(leads="Code,Address,Zip,Note\nCODE1,,,\nTEST,,,\n,,,called\n,99 Example Lane,00001,\n"
                            ",1 Example Lane,,\n,1 Example Lane,00009,\n,31 Example Lane,00001,\n")
        reasons = self.reasons()
        self.assertEqual(sorted(row for _, row in reasons), ["3", "4", "5", "6", "7", "8"])
        self.assertIn("TEST", reasons["leads.csv", "3"])
        self.assertIn("no code and no address", reasons["leads.csv", "4"])
        self.assertIn("ZIP", reasons["leads.csv", "6"])
        self.assertIn("different ZIP", reasons["leads.csv", "7"])
        self.assertIn("not in pilot", reasons["leads.csv", "8"])
        self.assertIn("4 rows match no home", self.said)
        self.assertIn("1 test left out", self.said)
        self.assertIn("1 row for homes that were not in the pilot", self.said)

    def test_code_and_address_disagree(self):
        found = self.run_tool(leads="Code,Address,Zip\nCODE1,21 Example Lane,00001\nCODE2,99 Other Road,00001\n")
        self.assertEqual(found["Response", "card only"]["Count"], "2")
        self.assertEqual(found["Response", "no contact"]["Count"], "0")
        self.assertIn("row 22", self.reasons()["leads.csv", "2"])
        self.assertIn("no contact", self.reasons()["leads.csv", "2"])
        self.assertIn("address", self.reasons()["leads.csv", "3"])

    def test_a_friends_link_is_not_the_home_that_shared_it(self):
        found = self.run_tool(leads="Code,Ch,Address,Zip\nCODE1,ref,,\nCODE2,ref,21 Example Lane,00001\n"
                                    ",ref,,\nCODE3,ref,3 Example Lane,00001\n")
        self.assertEqual(found["Response", "card only"]["Count"], "0")
        self.assertEqual(found["Response", "no contact"]["Count"], "1")
        for row in "245":
            self.assertIn("does not count for the home that shared it", self.reasons()["leads.csv", row])
        self.assertIn("3 rows shared by a neighbor", self.said)

    def test_appointments_and_sales(self):
        found = self.run_tool(
            leads="Code\nCODE1\n",
            appointments="Address,Zip,Status\n1 Example Lane,00001,Cancelled\n1 Example Lane,00001,Kept\n"
                         "11 Example Lane,00001,No Show\n21 Example Lane,00001,Completed\n",
            sales="Address,Zip\n1 Example Lane,00001\n1 Example Lane,00001\n12 Example Lane,00001\n")
        counts = {key: row["Count"] for key, row in found.items()}
        self.assertEqual([counts["Kept appointment", g] for g in GROUPS], ["1", "0", "1"])
        self.assertEqual([counts["Sale", g] for g in GROUPS], ["1", "1", "0"])
        # a home that is only in the appointments or sales file did respond
        self.assertEqual([counts["Response", g] for g in GROUPS], ["1", "2", "1"])
        self.assertIn("3 homes have an appointment or a sale but no lead", self.said)

    def test_unknown_status_stops_and_can_be_settled(self):
        files = dict(appointments="Code,Status\nCODE1,Demo no sale\nCODE2,Reset\n")
        self.assertIsNone(self.run_tool(**files))
        self.assertIn("Demo no sale", self.said)
        self.assertIn("--kept", self.said)
        found = self.run_tool("--kept", "demo no sale", **files)
        self.assertEqual(found["Kept appointment", "card only"]["Count"], "1")
        self.assertIn("Reset", self.said)

    def test_cancelled_sales_do_not_count(self):
        found = self.run_tool(sales="Code,Status\nCODE1,Sold\nCODE2,Cancelled\n")
        self.assertEqual(found["Sale", "card only"]["Count"], "1")

    def test_measures_without_a_file_are_not_reported_as_zero(self):
        found = self.run_tool(leads="Code\nCODE1\n")
        self.assertNotIn(("Sale", "card only"), found)

    def test_only_rows_inside_the_90_days_count(self):
        found = self.run_tool("--mailed", "2026-01-10", leads="Code,Date\nCODE1,2026-01-09\nCODE2,1/10/2026\n"
                              "CODE3,2026-04-10\nCODE4,2026-04-11\n")
        self.assertEqual(found["Response", "card only"]["Count"], "2")
        self.assertIn("2 rows outside the dates", self.said)
        self.assertIn(("leads.csv", "2"), self.reasons())

    def test_scans_and_costs(self):
        found = self.run_tool("--cost-card-only", "$1,000", "--cost-card-email", "1500",
                              leads="Code\nCODE1\nCODE2\n",
                              appointments="Code,Kept\nCODE1,Yes\n", sales="Code\n" "CODE11\n",
                              scans="code,ch,step,visit\nCODE1,mail,arrived,a\nCODE1,mail,opened,a\nCODE2,id,arrived,b\n"
                                    "CODE3,,arrived,c\nCODE4,ref,arrived,d\nCODE11,email,arrived,e\n"
                                    "TEST,mail,arrived,f\nTEST,mail,opened,f\n")
        costs = {(row["Measure"], row["Group"]): row["Cost each"] for row in self.table("results.csv")}
        self.assertEqual(costs["Scan", "card only"], "333.33")
        self.assertEqual(costs["Response", "card only"], "500.00")
        self.assertEqual(costs["Kept appointment", "card only"], "1000.00")
        self.assertEqual(costs["Sale", "card only"], "")
        self.assertEqual(costs["Sale", "card plus email"], "1500.00")
        self.assertEqual(found["Scan", "card only"]["Count"], "3")
        self.assertIn("2 rows", self.reasons()["scans.csv", "8"])

    def test_results_by_answer(self):
        self.run_tool(leads="Code,Answer\nCODE1,Noisy\nCODE1,Drafty\nCODE1,\nCODE2,drafty\nCODE3,\n,\n",
                      appointments="Code,Status\nCODE1,Kept\n")
        part = self.said.split("BY ANSWER")[1]
        self.assertRegex(part, r"Drafty +2 +1 of 2")
        self.assertRegex(part, r"No answer +1 +0 of 1")
        self.assertNotIn("Noisy", part)

    def test_answer_column_by_name(self):
        self.run_tool("--answer-column", "Why now", leads="Code,Why now\nCODE1,Drafty\n")
        self.assertIn("BY ANSWER", self.said)
        self.assertIsNone(self.fresh("--answer-column", "Nope", leads="Code,Why now\nCODE1,Drafty\n"))

    def test_the_names_the_page_sends(self):
        found = self.run_tool(
            "--mailed", "2026-01-10",
            leads="name,phone,code,test,submittedAt,concern,answer,channel\n"
                  "x,x,CODE1,false,2026-01-15T14:03:22.418Z,drafts,old name,mail\n"
                  "x,x,CODE2,false,2026-01-15T14:03:22.418Z,,noise,email\n"       # the older name still works
                  "x,x,,false,2026-01-15T14:03:22.418Z,drafts,,ref\n"
                  "x,x,,true,2026-01-15T14:03:22.418Z,drafts,,mail\n"
                  "x,x,test,false,2026-01-15T14:03:22.418Z,drafts,,mail\n",
            scans="step,code,visit,time,variant,channel,drop,concern,plain\n"
                  "arrived,CODE1,a,2026-01-15T14:03:22.418Z,a,mail,spring1,,false\n"
                  "arrived,CODE11,b,2026-01-15T14:03:22.418Z,a,email,spring1,,false\n"
                  "arrived,Test,c,2026-01-15T14:03:22.418Z,a,mail,spring1,,false\n"
                  "arrived,,d,2026-01-15T14:03:22.418Z,a,ref,spring1,,false\n")
        self.assertEqual(found["Response", "card only"]["Count"], "2")
        self.assertEqual(found["Scan", "card only"]["Count"], "1")
        self.assertEqual({row["Pilot code"]: row["Opening answer"] for row in self.table("homes.csv")
                          if row["Opening answer"]}, {"CODE1": "drafts", "CODE2": "noise"})
        self.assertIn("leads.csv, 5 rows: 2 homes, 2 tests left out, 1 row shared by a neighbor", self.said)
        self.assertIn("scans.csv, 4 rows: 2 homes opened the page, 1 test left out, 1 row shared by a neighbor",
                      self.said)
        self.assertIn("3 test rows were left out", self.said)
        self.assertIn("1 homes: 0 from the card, 1 from the email", self.said)

    def test_the_google_sheet_saved_as_csv(self):
        def lead(received, concern, channel, card, robot="", visit="0b9f7c1e", test="no"):
            return ('%s,yes,Sample Person,(410) 555-0123,,We will call.,"Would fix first: x.\nCall: any, time.",'
                    '2026-02-14,Half price per window,Terms,%s,%s,spring1,%s,%s,%s,Consent,'
                    '2026-01-15T14:03:22.418Z,"{""name"":""x""}",%s\n'
                    % (received, concern, channel, card, robot, visit, test))
        found = self.run_tool(
            "--mailed", "2026-01-10",
            leads=SHEET_LEADS + lead("1/15/2026 9:03:22", "drafts", "mail", "CODE1")
            + lead("1/20/2026 9:03:22", "", "mail", "CODE1")
            + lead("1/16/2026 9:03:22", "noise", "email", "CODE11", "too fast")
            + lead("1/16/2026 9:03:22", "noise", "ref", "")
            + lead("1/16/2026 9:03:22", "noise", "mail", "TEST", test="yes")
            + lead("1/16/2026 9:03:22", "", "", "", visit="test-1767900000000")      # what tryIt() sends
            + lead("1/9/2026 9:03:22", "noise", "mail", "CODE3")
            + lead("1/16/2026 9:03:22", "noise", "id", ""),
            scans=SHEET_STEPS + "1/15/2026 9:00:00,arrived,0b9f7c1e,CODE1,mail,spring1,a,,no,no,x\n"
            "1/15/2026 9:00:00,arrived,0b9f7c1f,TEST,mail,spring1,a,,no,yes,x\n")
        self.assertIn("8 rows: 2 homes, 2 tests left out, 1 more row for a home already counted, 1 row shared "
                      "by a neighbor, 1 row matches no home, 1 row outside the dates", self.said)
        self.assertRegex(self.said, r"drafts +1 ")
        self.assertIn("robot", self.reasons()["leads.csv", "4"])
        self.assertIn("column named Address", self.reasons()["leads.csv", "9"])
        # the sheet has no addresses, so a no-contact home could never be found: no lift may be shown
        for group in ("card only", "card plus email"):
            self.assertEqual(found["Response", group]["Lift in points"], "")
            self.assertIn("Not compared", found["Response", group]["What it means"])
        self.assertIn("Response cannot be compared with no contact", self.said)

    def test_two_lead_files_count_a_home_once(self):
        path = os.path.join(self.folder, "office.csv")
        with open(path, "w") as handle:
            handle.write("Address,Zip\n1 Example Lane,00001\n21 Example Lane,00001\n")
        found = self.run_tool("--leads", path, leads="Code\nCODE1\nCODE2\n")
        self.assertEqual([found["Response", g]["Count"] for g in GROUPS], ["2", "0", "1"])
        self.assertNotEqual(found["Response", "card only"]["Lift in points"], "")

    def test_the_two_sheets_mixed_up(self):
        steps, leads = SHEET_STEPS + "1/15/2026,arrived,v,CODE1,mail,,a,,no,no,x\n", "Card,Phone\nCODE1,x\n"
        self.assertIsNone(self.run_tool(leads=steps))
        self.assertIn("--scans", self.said)
        self.assertIsNone(self.run_tool(leads=leads, scans=leads))
        self.assertIn("Steps", self.said)

    def test_a_sale_with_a_cancelled_date_does_not_count(self):
        found = self.run_tool(sales="Code,soldAt,cancelledAt\nCODE1,2026-01-15,\nCODE2,2026-01-15,2026-01-17\n")
        self.assertEqual(found["Sale", "card only"]["Count"], "1")

    def test_the_day_of_a_lead_is_the_day_in_maryland(self):
        for text, day in (("2026-01-15T04:59:59.000Z", "2026-01-14"), ("2026-01-15T05:00:00.000Z", "2026-01-15"),
                          ("2026-07-15T03:59:59.000Z", "2026-07-14"), ("2026-07-15T04:00:00.000Z", "2026-07-15"),
                          ("2026-03-08T04:59:00.000Z", "2026-03-07"), ("2026-03-09T04:00:00.000Z", "2026-03-09"),
                          ("2026-11-01T04:00:00.000Z", "2026-11-01"), ("2026-11-02T04:59:00.000Z", "2026-11-01"),
                          ("1/15/2026 23:59:00", "2026-01-15")):
            with self.subTest(text):
                self.assertEqual(page_day(text).isoformat(), day)

    def fresh(self, *more, **files):
        self.out = os.path.join(self.folder, "other")
        return self.run_tool(*more, **files)

    def test_lift_is_against_no_contact(self):
        found = self.run_tool(leads="Code,Address,Zip\n" + "".join("CODE%d,,\n" % n for n in range(1, 10))
                              + ",21 Example Lane,00001\n")
        row = found["Response", "card only"]
        low, high = difference(9, 10, 1, 10)
        self.assertEqual((row["Lift in points"], row["Lift low"], row["Lift high"]),
                         ("80.00", "%.2f" % (low * 100), "%.2f" % (high * 100)))
        self.assertEqual(found["Response", "no contact"]["Lift in points"], "")
        self.assertIn("whether or not", self.said)

    def test_problems_make_nothing(self):
        good = "Code\nCODE1\n"
        for files, more, words in (
                (dict(), (), "--leads"),
                (dict(leads="Name\nx\n"), (), "code"),
                (dict(leads=good, assignment=ASSIGNMENT + "1 Example Ln,Sampletown,MD,00001,no contact\n"), (), "rows 2 and 34"),
                (dict(leads=good, codes="Code,Address,Zip\nA1,1 Example Lane,00001\na1,2 Example Lane,00001\n"), (), "rows 2 and 3"),
                (dict(leads=good), ("--mailed", "2026-01-10"), "date"),
                (dict(leads="Code,Date\nCODE1,soon\n"), ("--mailed", "2026-01-10"), "row 2"),
                (dict(leads="Code,Date\nCODE1,\n"), ("--mailed", "2026-01-10"), "row 2"),
                (dict(leads=good), ("--cost-card-only", "lots"), "lots"),
                (dict(appointments=good), (), "Status")):
            with self.subTest(words):
                self.assertIsNone(self.run_tool(*more, **files))
                self.assertIn(words, self.said)

    def test_without_codes_it_says_so(self):
        found = self.run_tool(codes=None, leads="Code,Address,Zip\nCODE1,,\nCODE2,2 Example Lane,00001\n")
        self.assertEqual(found["Response", "card only"]["Count"], "1")
        self.assertIn("--codes", self.said)


# The first rows of the two sheets, word for word from docs/email-receiver/receiver.gs
SHEET_LEADS = ("Received,Emailed,Name,Phone,Best time,They were told,Brief,Honor offer through,Offer,Terms,"
               "Would fix first,Came from,Mailing,Card,Looks like a robot,Visit,Consent text,"
               "Sent by the phone at,Everything,Test\n")
SHEET_STEPS = ("Received,Step,Visit,Card,Came from,Mailing,Version,Would fix first,Without 3D,Test,"
               "Sent by the phone at\n")
GROUPS = ["card only", "card plus email", "no contact"]

if __name__ == "__main__":
    unittest.main()
