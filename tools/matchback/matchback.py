#!/usr/bin/env python3
"""Matches leads, appointments and sales back to the homes in the pilot, and compares the groups.

    python3 matchback.py --assignment assignment.csv --codes code-book.csv --leads leads.csv
        --appointments appointments.csv --sales sales.csv --mailed 2027-03-01

Every home counts in the group it was assigned to, whether or not it scanned.
See README.md. Needs Python 3.8 or newer and nothing else.
"""

import argparse
import collections
import datetime
import math
import os
import re
import sys
from statistics import NormalDist

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
from tool_kit import (CARD_EMAIL, CARD_ONLY, GROUPS, LEFT_OUT, NO_CONTACT, Parser, Problem,  # noqa: E402
                      address_columns, count, find_column, groups_for, key_of, keys_for, need_column,
                      read_date, read_home, read_table, run, stop_if, write_table, write_text)

Z = NormalDist().inv_cdf(0.975)                 # 95% confidence, two-sided
TOO_FEW = 10                                    # responding homes in the two groups together
SCAN, RESPONSE, KEPT, SALE = "Scan", "Response", "Kept appointment", "Sale"

FILES = ("leads", "appointments", "sales", "scans")
# In each list the first name that a file has is the one used. The gift page's own names, and those of
# the Google Sheet that takes its requests, come from docs/lead-receiver.md, docs/measurement.md and
# docs/email-receiver/receiver.gs.
DATE_NAMES = {
    "leads": ["received", "received at", "lead date", "date", "submitted at", "sent by the phone at",
              "created", "created date", "date created", "created at", "inquiry date", "time"],
    "appointments": ["appointment date", "appt date", "date", "appointment", "scheduled date"],
    "sales": ["sale date", "sold date", "date sold", "contract date", "date", "close date", "sold at"],
    "scans": ["received", "received at", "time", "sent by the phone at", "date", "scanned at"],
}
KEPT_NAMES = ["kept", "appointment status", "status", "outcome", "result", "disposition"]
SOLD_NAMES = ["sale status", "status", "outcome", "result"]
CANCELLED_NAMES = ["cancelled at", "canceled at", "cancelled date", "canceled date", "cancellation date"]
CARD_NAMES = ["card", "card code"]
CHANNEL_NAMES = ["channel", "came from", "ch"]
ROBOT_NAMES = ["suspect", "looks like a robot"]
ANSWER_NAMES = ["concern", "would fix first", "answer", "opening answer", "opening question", "first answer", "question 1"]

KEPT_WORDS = {"kept", "completed", "complete", "sat", "ran", "held", "attended", "demoed", "sold",
              "yes", "y", "true", "1"}
NOT_KEPT_WORDS = {"", "cancelled", "canceled", "no show", "noshow", "not kept", "missed", "not home",
                  "scheduled", "rescheduled", "pending", "confirmed", "set", "open", "no", "n", "false", "0"}
SOLD_WORDS = {"sold", "sale", "won", "closed won", "signed", "completed", "complete", "installed",
              "yes", "y", "true", "1"}
NOT_SOLD_WORDS = {"", "cancelled", "canceled", "lost", "closed lost", "rescinded", "not sold", "no sale",
                  "no", "n", "false", "0"}


# --------------------------------------------------------------------------
# Statistics
# --------------------------------------------------------------------------

def wilson(hits, homes):
    """95% range for one rate: Wilson's score interval. It stays sensible when counts are small."""
    rate, square = hits / homes, Z * Z
    middle = rate + square / (2 * homes)
    reach = Z * math.sqrt(rate * (1 - rate) / homes + square / (4 * homes * homes))
    scale = 1 + square / homes
    low = 0.0 if hits == 0 else (middle - reach) / scale
    high = 1.0 if hits == homes else (middle + reach) / scale
    return low, high


def difference(hits_a, homes_a, hits_b, homes_b):
    """95% range for rate A minus rate B: Newcombe's method 10, built from the two Wilson ranges."""
    a, b = hits_a / homes_a, hits_b / homes_b
    (low_a, high_a), (low_b, high_b) = wilson(hits_a, homes_a), wilson(hits_b, homes_b)
    return (a - b - math.hypot(a - low_a, high_b - b), a - b + math.hypot(high_a - a, b - low_b))


def reading(hits_a, homes_a, hits_b, homes_b):
    """What a comparison means, in words."""
    low, high = difference(hits_a, homes_a, hits_b, homes_b)
    if low <= 0 <= high:
        text = "The range includes zero, so this could be luck."
    elif low > 0:
        text = "Higher. The range does not include zero."
    else:
        text = "Lower. The range does not include zero."
    if hits_a + hits_b < TOO_FEW:
        text += " Too few to rely on: %d in the two groups together." % (hits_a + hits_b)
    return text


# --------------------------------------------------------------------------
# What the gift page sends
# --------------------------------------------------------------------------

TEST_CODE = "TEST"


def clean_code(text):
    """A code the way the page passes it on: only letters, digits and _ . - count. Printed in capitals."""
    return re.sub(r"[^\w.-]", "", text).upper()


def page_day(text):
    """The day of a lead or a step. The page writes the time in UTC, and the day is wanted in Maryland."""
    stamp = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):\d\d(?:\.\d+)?Z\Z", text)
    if not stamp:
        return read_date(text)
    read_date(text)                                            # a day that does not exist gets plain words
    try:
        moment = datetime.datetime(*map(int, stamp.groups()))
    except ValueError:
        raise ValueError("%r is not a time" % text)
    sunday = lambda month, day: day + (6 - datetime.date(moment.year, month, day).weekday())   # noqa: E731
    summer = (datetime.datetime(moment.year, 3, sunday(3, 8), 7) <= moment
              < datetime.datetime(moment.year, 11, sunday(11, 1), 6))
    return (moment - datetime.timedelta(hours=4 if summer else 5)).date()


# --------------------------------------------------------------------------
# The homes of the pilot
# --------------------------------------------------------------------------

class Homes:
    """The assignment file, with every way to find a home in it."""

    def __init__(self, table):
        self.table = table
        self.group, self.first_row, self.row = {}, {}, {}
        self.by_zip, self.by_city = {}, collections.defaultdict(list)
        self.codes, self.streets = {}, set()
        columns = address_columns(table.columns)
        problems = []
        for key, group, row in zip(keys_for(table), groups_for(table), table.rows):
            if self.group.setdefault(key, group) != group:
                problems.append("rows %d and %d are the same address in different groups"
                                % (self.first_row[key], row.number))
            if key in self.first_row:
                continue
            self.first_row[key], self.row[key] = row.number, row
            home = read_home(row, columns)
            if home.zip:
                self.by_zip[home.street, home.zip] = key
                self.streets.add(home.street)
            if home.city:
                self.by_city[home.street, home.city].append((home, key))
        stop_if(problems, table.path)
        self.size = collections.Counter(self.group.values())

    def find(self, home):
        """(household, None) or (None, why not)."""
        if not home.street:
            return None, "no address"
        here = [(other, key) for other, key in self.by_city.get((home.street, home.city), [])
                if not (home.state and other.state and home.state != other.state)]
        if home.zip:
            if (home.street, home.zip) in self.by_zip:
                return self.by_zip[home.street, home.zip], None
            if any(other.zip for other, _ in here) or home.street in self.streets:
                hint = "no home at this address and ZIP, but the same street address has a different ZIP " \
                       "in the assignment file"
            else:
                hint = "the address is not in the assignment file"
            here = [(other, key) for other, key in here if not other.zip]
            if not here:
                return None, hint
        elif not home.city:
            return None, "the address needs a ZIP code or a city"
        if len(here) > 1:
            return None, "the address fits more than one home. Add the ZIP code"
        return (here[0][1], None) if here else (None, "the address is not in the assignment file")

    def add_codes(self, table):
        """Learns the codes in a file that has a code and an address on each row."""
        column = need_column(table, "code")
        need_column(table, "address")
        columns = address_columns(table.columns)
        rows, problems, strangers = {}, [], 0
        for row in table.rows:
            code = clean_code(row[column])
            if code in ("", TEST_CODE):
                continue
            try:
                home = read_home(row, columns)
                key_of(home)
            except ValueError as error:
                problems.append("row %d %s" % (row.number, error))
                continue
            key, _ = self.find(home)
            strangers += key is None
            if self.codes.setdefault(code, key) != key:
                problems.append(("rows %d and %d have the same code for two homes" % (rows[code], row.number))
                                if code in rows else
                                "row %d has a code that another file gives to another home" % row.number)
            rows.setdefault(code, row.number)
        stop_if(problems, table.path)
        return strangers


# --------------------------------------------------------------------------
# One export
# --------------------------------------------------------------------------

def _all_named(table, names):
    """The columns that have one of these names, in the order of the names."""
    have = {re.sub(r"[^a-z0-9]", "", column.lower()): column for column in table.columns}
    return [have[n.replace(" ", "")] for n in names if n.replace(" ", "") in have]


def _named(table, names):
    """The first of these column names that the file has, or None."""
    return next(iter(_all_named(table, names)), None)


class Export:
    """A leads, appointments, sales or scans file, and what became of each of its rows."""

    def __init__(self, kind, path):
        self.kind, self.table = kind, read_table(path)
        self.name = os.path.basename(path)
        self.code = find_column(self.table.columns, "code") or _named(self.table, CARD_NAMES)
        self.address = address_columns(self.table.columns)
        self.channel = _named(self.table, CHANNEL_NAMES)
        self.robot = _named(self.table, ROBOT_NAMES) if kind == "leads" else None
        steps = _named(self.table, ["step"])
        if kind != "scans" and steps:
            raise Problem("%s holds the steps people took on the page, not %s. Give it with --scans."
                          % (path, kind))
        if kind == "scans" and not steps and _named(self.table, ["phone"]):
            raise Problem("%s holds phone numbers, so it is not the file with the steps. In the Google Sheet,\n"
                          "save the sheet called Steps for --scans, and the one called Leads for --leads." % path)
        self.fate = collections.Counter()
        self.notes = []                         # (row number, what to know, was it counted)
        self.matched = []                       # (row, household)
        if not self.code and not self.address["address"]:
            raise Problem("%s has no column for a code or an address, so nothing in it can be matched.\n"
                          "Name one \"Code\" or \"Address\". The columns in it are: %s"
                          % (path, ", ".join(self.table.columns)))
        self.rows = [row for row in self.table.rows if not self.is_test(row)]
        left = {row.number for row in self.rows}
        self.notes += [(row.number, "a test (code TEST, or marked as a test). Left out", False)
                       for row in self.table.rows if row.number not in left]
        self.fate["test"] = len(self.table.rows) - len(self.rows)
        self.has_addresses = bool(self.address["address"]) and any(
            row[self.address["address"]] for row in self.rows)

    def is_test(self, row):
        """The code TEST, the page's own mark for a test, or the sample request the Google script sends."""
        if self.code and clean_code(row[self.code]) == TEST_CODE:
            return True
        mark, visit = _named(self.table, ["test"]), _named(self.table, ["visit"])
        return bool(mark and row[mark].lower() in ("yes", "true", "1", "y")
                    or visit and re.match(r"test-\d+\Z", row[visit]))

    def channel_of(self, row):
        """How they came, in the page's own short words."""
        text = row[self.channel].lower() if self.channel else ""
        return "ref" if "neighbor" in text or "neighbour" in text else text

    def inside(self, window):
        """The rows inside the dates that count."""
        if not window:
            return self.rows
        column = _named(self.table, DATE_NAMES[self.kind])
        if not column:
            raise Problem("%s has no column with a date, which --mailed needs. Name it \"Date\".\n"
                          "The columns in it are: %s" % (self.table.path, ", ".join(self.table.columns)))
        read = page_day if self.kind in ("leads", "scans") else read_date
        rows, problems = [], []
        for row in self.rows:
            try:
                day = read(row[column]) if row[column] else None
            except ValueError as error:
                problems.append("row %d: %s" % (row.number, error))
                continue
            if day is None:
                problems.append("row %d has no date in the column %s" % (row.number, column))
            elif window[0] <= day <= window[1]:
                rows.append(row)
            else:
                self.fate["outside"] += 1
                self.notes.append((row.number, "outside the dates that count: %s" % day, False))
        stop_if(problems, self.table.path)
        return rows

    def match(self, homes, window):
        for row in self.inside(window):
            key, note = self._find(row, homes)
            if key and homes.group[key] == LEFT_OUT:
                self.fate["not in pilot"] += 1
                self.notes.append((row.number, "this home was not in the pilot (\"%s\")" % LEFT_OUT, False))
                continue
            if note:
                self.notes.append((row.number, note, bool(key)))
            if key and self.robot and row[self.robot] not in ("", "[]"):
                self.notes.append((row.number, "may have been sent by a robot (%s). Check that it is a person"
                                   % row[self.robot], True))
            if key:
                self.matched.append((row, key))
            else:
                self.fate["friend" if self.channel_of(row) == "ref" else "no match"] += 1

    def _find(self, row, homes):
        """(household or None, something to know or None). The code first, then the address."""
        code = clean_code(row[self.code]) if self.code else ""
        friend = self.channel_of(row) == "ref"
        try:
            home = read_home(row, self.address)
            by_address, why = homes.find(home)
        except ValueError as error:
            home, by_address, why = None, None, "the address %s" % error
        by_code = homes.codes.get(code) if not friend else None
        if by_code:
            if by_address and by_address != by_code:
                return by_code, ("code %s belongs to the home on row %d (%s) of the assignment file, but the "
                                 "address is the home on row %d (%s). Counted by the code"
                                 % (code, homes.first_row[by_code], homes.group[by_code],
                                    homes.first_row[by_address], homes.group[by_address]))
            if home and home.street and not by_address:
                return by_code, "the address is not the one code %s was mailed to. Counted by the code" % code
            return by_code, None
        if friend:
            # The neighbor's link has no code. If a row has one all the same, it is not the neighbor's.
            if by_address and by_address != homes.codes.get(code):
                return by_address, "a neighbor shared the page with this home. Counted by its own address"
            return None, "a neighbor shared the page with them, so this does not count for the home that " \
                         "shared it" + ("" if by_address or why == "no address" else ", and " + why)
        if by_address:
            return by_address, ("code %s is not known. Matched by address" % code) if code else None
        if not code:
            return None, why if why != "no address" else "no code and no address" + (
                ". If you know the address, add it in a column named Address" if self.kind != "scans" else "")
        known = "belongs to a home that is not in the assignment file" if code in homes.codes else "is not known"
        return None, "code %s %s%s" % (code, known, "" if why == "no address" else ", and " + why)


def yes_rows(export, names, yes, no, chosen, option, what, required):
    """The matched rows whose status means yes. A status nobody has explained stops the run."""
    column = _named(export.table, names)
    if not column:
        if required:
            raise Problem("%s has no column that says whether the appointment was kept. Name it \"Status\".\n"
                          "The columns in it are: %s" % (export.table.path, ", ".join(export.table.columns)))
        cancelled = _named(export.table, CANCELLED_NAMES)
        good = [(row, key) for row, key in export.matched if not (cancelled and row[cancelled])]
        gone = len(export.matched) - len(good)
        return good, [("Cancelled", gone)] if gone else []
    plain = lambda text: " ".join(re.findall(r"[a-z0-9]+", text.lower()))   # noqa: E731
    if chosen:
        yes, no = {plain(word) for word in chosen.split(",") if plain(word)}, None
    unknown, others = collections.OrderedDict(), collections.Counter()
    good = []
    for row in export.rows:
        if no is not None and plain(row[column]) not in yes | no:
            unknown.setdefault(row[column], row.number)
    if unknown:
        raise Problem("Nothing was made. In %s, the column %s has words this tool does not know:\n  %s\n"
                      "Type all the words that mean %s, like this:  %s \"%s\"\n"
                      "Everything else then counts as not %s."
                      % (export.table.path, column,
                         "\n  ".join("%s (first on row %d)" % pair for pair in unknown.items()),
                         what, option, ",".join(list(unknown)[:2]), what))
    for row, key in export.matched:
        if plain(row[column]) in yes:
            good.append((row, key))
        else:
            others[row[column] or "(empty)"] += 1
    return good, others.most_common()


# --------------------------------------------------------------------------
# The report
# --------------------------------------------------------------------------

def pct(rate):
    return "%.2f%%" % (rate * 100)


def rate_lines(hits, homes, groups, blind):
    lines = []
    for group in groups:
        size = homes.size[group]
        low, high = wilson(hits[group], size)
        lines.append("  %-16s %6s of %-7s %7s   range %s to %s"
                     % (group, "{:,}".format(hits[group]), "{:,}".format(size),
                        pct(hits[group] / size), pct(low), pct(high)))
    pairs = [(group, NO_CONTACT) for group in groups if group != NO_CONTACT and NO_CONTACT in groups]
    if blind:
        pairs = []
        lines += ["  NOT COMPARED WITH NO CONTACT: " + BLIND]
    if CARD_ONLY in groups and CARD_EMAIL in groups:
        pairs.append((CARD_EMAIL, CARD_ONLY))
    for one, other in pairs:
        numbers = hits[one], homes.size[one], hits[other], homes.size[other]
        low, high = difference(*numbers)
        lines += ["  %s against %s: %+.2f points (range %+.2f to %+.2f)"
                  % (one.capitalize(), other,
                     (numbers[0] / numbers[1] - numbers[2] / numbers[3]) * 100, low * 100, high * 100),
                  "    " + reading(*numbers)]
    return lines


BLIND = "no row in these files has an address, and a no-contact home has no code"


def answer_lines(answers, kept, sold):
    """Kept appointments and sales by the first answer each home gave."""
    names, homes = {}, collections.defaultdict(set)
    for key, answer in answers.items():
        plain = answer.lower()
        names.setdefault(plain, answer or "No answer")
        homes[plain].add(key)
    lines = ["  %-32s %6s   %-34s %s" % ("Answer", "Homes", "Kept appointment", "Sale")]
    for plain in sorted(homes, key=lambda text: (text == "", -len(homes[text]), text)):
        cells = []
        for done in (kept, sold):
            if done is None:
                cells.append("no file")
                continue
            hits, size = len(homes[plain] & done), len(homes[plain])
            low, high = wilson(hits, size)
            cells.append("%d of %d (%.0f%% to %.0f%%)" % (hits, size, low * 100, high * 100))
        lines.append("  %-32s %6d   %-34s %s" % (names[plain][:32], len(homes[plain]), cells[0], cells[1]))
    return lines


def file_line(export, counted, word):
    """Where every row of a file went. The numbers add up to the number of rows."""
    parts = [count(counted, *word)]
    fate = export.fate
    for name, one, many in (("test", "test left out", "tests left out"),
                            ("repeat", "more row for a home already counted", "more rows for homes already counted"),
                            ("other status", "row with another status", "rows with another status"),
                            ("friend", "row shared by a neighbor", "rows shared by a neighbor"),
                            ("not in pilot", "row for homes that were not in the pilot",
                             "rows for homes that were not in the pilot"),
                            ("no match", "row matches no home", "rows match no home"),
                            ("outside", "row outside the dates", "rows outside the dates")):
        if fate[name]:
            parts.append(count(fate[name], one, many))
    assert counted + sum(fate.values()) == len(export.table.rows)
    return "  %s, %s: %s" % (export.name, count(len(export.table.rows), "row"), ", ".join(parts))


def money(text):
    try:
        number = float(re.sub(r"[$,\s]", "", text))
    except ValueError:
        number = -1
    if not 0 <= number < float("inf"):
        raise argparse.ArgumentTypeError("%r is not an amount of money" % text)
    return number


def read_window(options):
    if not options.mailed:
        return None
    try:
        first = read_date(options.mailed)
    except ValueError as error:
        raise Problem("--mailed: %s" % error)
    if options.days < 1:
        raise Problem("--days must be 1 or more.")
    return first, first + datetime.timedelta(days=options.days)


def read_answers(exports, chosen):
    """({home: what it would fix first}, was there a column). A later request replaces an earlier one, but
    an empty answer replaces nothing, as docs/lead-receiver.md asks."""
    found, any_column = [], False
    for export in exports:
        columns = _all_named(export.table, [re.sub(r"[^a-z0-9]", "", chosen.lower())] if chosen else ANSWER_NAMES)
        any_column = any_column or bool(columns)
        dates = _named(export.table, DATE_NAMES["leads"])
        for row, key in export.matched:
            text = next((row[column] for column in columns if row[column]), "")
            try:
                day = page_day(row[dates]) if dates else datetime.date.min
            except ValueError:
                day = datetime.date.min
            found.append((day, key, text))
    if chosen and exports and not any_column:
        raise Problem("No leads file has a column named %s. The columns are: %s"
                      % (chosen, ", ".join(name for export in exports for name in export.table.columns)))
    answers = {}
    for _, key, text in sorted(found, key=lambda one: one[0]):  # rows of the same day stay in the file's order
        answers[key] = text or answers.get(key, "")
    return answers, any_column


def main():
    parser = Parser(
        "python3 matchback.py --assignment assignment.csv --codes code-book.csv --leads leads.csv "
        "--mailed 2027-03-01",
        description="Matches leads, appointments and sales to the homes in the pilot and compares the groups.")
    parser.add_argument("--assignment", required=True, metavar="FILE", help="the file the split tool made")
    parser.add_argument("--codes", nargs="+", action="extend", default=[], metavar="FILE",
                        help="code-book.csv or cards.csv from the gift-qr tool")
    for kind in FILES:
        parser.add_argument("--" + kind, nargs="+", action="extend", default=[], metavar="FILE",
                            help="one or more files with %s" % kind)
    parser.add_argument("--mailed", metavar="DATE", help="the day of the mailing. Only rows from then on count")
    parser.add_argument("--days", type=int, default=90, help="how many days after the mailing count (default: 90)")
    parser.add_argument("--kept", metavar="WORDS", help="the words that mean an appointment was kept, "
                        "with commas between them")
    parser.add_argument("--sold", metavar="WORDS", help="the words that mean a sale stands")
    parser.add_argument("--answer-column", metavar="NAME", help="the column of the leads file with the answer "
                        "to the opening question")
    parser.add_argument("--cost-card-only", type=money, metavar="DOLLARS", help="all costs of that group")
    parser.add_argument("--cost-card-email", type=money, metavar="DOLLARS", help="all costs of that group")
    parser.add_argument("--out", default=os.path.join(HERE, "out"), metavar="FOLDER",
                        help="where to put the results (default: out/ beside this script)")
    options = parser.parse_args()

    paths = {kind: getattr(options, kind) for kind in FILES}
    if not any(paths[kind] for kind in ("leads", "appointments", "sales")):
        raise Problem("Give at least one of --leads, --appointments and --sales, for example:\n"
                      "  --leads leads.csv")
    window = read_window(options)
    table = read_table(options.assignment)
    homes = Homes(table)
    groups = [group for group in GROUPS if homes.size[group]]
    if not groups:
        raise Problem("No home in %s is in one of the three groups. Use the file the split tool made."
                      % table.path)
    warnings, strangers = [], 0
    if find_column(table.columns, "code"):
        homes.add_codes(table)
    for path in options.codes:
        strangers += homes.add_codes(read_table(path))
    if strangers:
        warnings.append("%s to homes that are not in the assignment file. Check that both files belong to "
                        "the same mailing." % count(strangers, "code belongs", "codes belong"))
    wrong = sum(key is not None and homes.group[key] in (NO_CONTACT, LEFT_OUT) for key in homes.codes.values())
    if wrong:
        warnings.append("%s to homes that were not meant to get a card. If those were mailed, the "
                        "comparison is weaker." % count(wrong, "code belongs", "codes belong"))
    if not homes.codes:
        warnings.append("No codes were given, so rows were matched by address only. Add --codes with the "
                        "code book to match scans.")

    exports = {kind: [Export(kind, path) for path in paths[kind]] for kind in FILES if paths[kind]}
    everything = [export for kind in exports for export in exports[kind]]
    names = collections.Counter(export.name for export in everything)
    for export in everything:
        if names[export.name] > 1:
            export.name = export.table.path                    # two files with one name in two folders
        export.match(homes, window)

    # Which homes did what. A home counts once, however many rows it has.
    did = {}
    files, statuses = [], []

    def tally(rows_of, word):
        """rows_of: [(file, the rows in it that count)]. A home that is in two files counts in the first."""
        found = set()
        for export, rows in rows_of:
            new = {key for _, key in rows} - found
            export.fate["repeat"] += len(rows) - len(new)
            files.append(file_line(export, len(new), word))
            found |= new
        return found

    leads = tally([(export, export.matched) for export in exports.get("leads", [])], ("home", "homes"))
    answers, answer_column = read_answers(exports.get("leads", []), options.answer_column)
    responded = set(leads)
    for kind, measure, names, yes, no, chosen, option, what, word in (
            ("appointments", KEPT, KEPT_NAMES, KEPT_WORDS, NOT_KEPT_WORDS, options.kept, "--kept", "kept",
             ("home kept one", "homes kept one")),
            ("sales", SALE, SOLD_NAMES, SOLD_WORDS, NOT_SOLD_WORDS, options.sold, "--sold", "sold",
             ("home bought", "homes bought"))):
        if kind in exports:
            rows_of = []
            for export in exports[kind]:
                rows, others = yes_rows(export, names, yes, no, chosen, option, what, kind == "appointments")
                export.fate["other status"] += len(export.matched) - len(rows)
                rows_of.append((export, rows))
                responded |= {key for _, key in export.matched}
                if others:
                    statuses.append("  Not counted as %s in %s: %s" % (what, export.name, ", ".join(
                        "%s (%d)" % pair for pair in others)))
            did[measure] = tally(rows_of, word)
    did[RESPONSE] = responded

    # A no-contact home has no code. Without addresses it can never be found, and any lift would be made up.
    def blind(kind):
        return kind in exports and not any(export.has_addresses for export in exports[kind])
    unseen = {KEPT: blind("appointments"), SALE: blind("sales"), RESPONSE: blind("leads") or (
        "leads" not in exports and all(blind(kind) for kind in exports if kind != "scans"))}
    if NO_CONTACT not in groups:
        unseen = {}
    for measure, what in ((RESPONSE, "--leads"), (KEPT, "--appointments"), (SALE, "--sales")):
        if unseen.get(measure) and measure in did:
            warnings.append("%s cannot be compared with no contact, because %s.\n    Give %s a file with "
                            "addresses as well: every one the company got, with or without a card."
                            % (measure, BLIND, what))

    by_card, by_email = set(), set()
    if "scans" in exports:
        rows_of = []
        for export in exports["scans"]:
            own = [(row, key) for row, key in export.matched if export.channel_of(row) != "ref"]
            export.fate["friend"] += len(export.matched) - len(own)
            for row, key in own:
                (by_email if export.channel_of(row) == "email" else by_card).add(key)
            rows_of.append((export, own))
            # One visit makes many rows, so rows about the same thing become one line.
            together = collections.OrderedDict()
            for number, note, counted in export.notes:
                together.setdefault((note, counted), []).append(number)
            export.notes = [(numbers[0], note + (" (%d rows)" % len(numbers) if len(numbers) > 1 else ""),
                             counted) for (note, counted), numbers in together.items()]
        did[SCAN] = tally(rows_of, ("home opened the page", "homes opened the page"))

    measures = [m for m in (SCAN, RESPONSE, KEPT, SALE) if m in did]
    hits = {m: collections.Counter(homes.group[key] for key in did[m]) for m in measures}
    costs = {CARD_ONLY: options.cost_card_only, CARD_EMAIL: options.cost_card_email}

    # ---- The report
    say = ["PILOT RESULTS", "",
           "Every home counts in the group it was assigned to, whether or not it scanned.",
           "A home counts once, however many times it got in touch.",
           "\"Range\" is the 95% confidence interval: the real rate is likely to be inside it."]
    if window:
        say.append("Only rows from %s to %s count (%d days)." % (window[0], window[1], options.days))
        if datetime.date.today() <= window[1]:
            say.append("Those days are not over yet, so these results are not final.")
    else:
        say.append("No --mailed date was given, so rows from before the mailing count too, if there are any.")
    titles = {RESPONSE: "RESPONSE (a lead, an appointment or a sale)", KEPT: "KEPT APPOINTMENTS", SALE: "SALES"}
    for measure in (RESPONSE, KEPT, SALE):
        if measure in did:
            say += ["", titles[measure]] + rate_lines(hits[measure], homes, groups, unseen.get(measure))
    if NO_CONTACT not in groups:
        say += ["", "There is no \"no contact\" group in the assignment file, so the lift cannot be worked out."]
    else:
        say += ["", "Several comparisons are made here. Even if nothing worked, about 1 in 20 would look real."]

    if SCAN in did:
        say += ["", "OPENED THE PAGE"]
        for group in groups:
            say.append("  %-16s %d homes: %d from the card, %d from the email" % (
                group, hits[SCAN][group], sum(homes.group[k] == group for k in by_card),
                sum(homes.group[k] == group for k in by_email)))
        say.append("  A home can be in both. This does not decide its group.")

    each = {}
    if any(cost is not None for cost in costs.values()):
        say += ["", "COST"]
        words = {SCAN: "scan (home that opened the page)", RESPONSE: "lead (home that responded)",
                 KEPT: "kept appointment", SALE: "sale"}
        for group in (CARD_ONLY, CARD_EMAIL):
            if costs[group] is None or group not in groups:
                continue
            say.append("  %s, ${:,.2f} in all".format(costs[group]) % group.capitalize())
            for measure in measures:
                number = hits[measure][group]
                if number:
                    each[measure, group] = costs[group] / number
                say.append("    per %-34s %s" % (words[measure], "${:,.2f}".format(costs[group] / number)
                                                 if number else "none yet"))
        say.append("  These include homes that would have called without a card. No contact shows how many.")

    if answer_column and answers:
        say += ["", "BY ANSWER TO THE OPENING QUESTION"]
        say += answer_lines(answers, did.get(KEPT), did.get(SALE))
        say.append("  Only homes that sent a lead have an answer, so this cannot be compared with no contact.")

    say += ["", "WHERE EVERY ROW WENT"] + files + statuses
    late = len(responded - leads)
    if late and "leads" in exports:
        say.append("  %s an appointment or a sale but no lead. Counted as a response."
                   % count(late, "home has", "homes have"))
    tests = sum(export.fate["test"] for export in everything)
    if tests:
        say.append("  %s left out: the code TEST, or marked as a test."
                   % count(tests, "test row was", "test rows were"))
    notes = [(export, note) for export in everything for note in sorted(export.notes)]
    if notes:
        say.append("  %s in rows-to-check.csv, with the reason."
                   % count(len(notes), "line is", "lines are"))
    if warnings:
        say += ["", "CHECK"] + ["  " + warning for warning in warnings]
    report = "\n".join(say) + "\n"

    # ---- The files
    results = []
    for measure in measures:
        for group in groups:
            size, number = homes.size[group], hits[measure][group]
            low, high = wilson(number, size)
            line = {"Measure": measure, "Group": group, "Homes": size, "Count": number,
                    "Rate %": "%.2f" % (number / size * 100), "Rate low": "%.2f" % (low * 100),
                    "Rate high": "%.2f" % (high * 100)}
            if (measure, group) in each:
                line["Cost each"] = "%.2f" % each[measure, group]
            if measure != SCAN and group != NO_CONTACT and NO_CONTACT in groups:
                numbers = number, size, hits[measure][NO_CONTACT], homes.size[NO_CONTACT]
                low, high = difference(*numbers)
                line.update({"What it means": "Not compared: %s" % BLIND} if unseen.get(measure) else {"Lift in points": "%.2f" % ((number / size - numbers[2] / numbers[3]) * 100),
                             "Lift low": "%.2f" % (low * 100), "Lift high": "%.2f" % (high * 100),
                             "What it means": reading(*numbers)})
            results.append(line)
    write_table(os.path.join(options.out, "results.csv"),
                ["Measure", "Group", "Homes", "Count", "Rate %", "Rate low", "Rate high", "Lift in points",
                 "Lift low", "Lift high", "What it means", "Cost each"], results)

    code_of = {key: code for code, key in homes.codes.items() if key}
    address = address_columns(table.columns)
    kept_columns = [name for name in address.values() if name]
    done = [(m, {SCAN: "Opened the page", RESPONSE: "Responded", KEPT: "Kept appointment", SALE: "Bought"}[m])
            for m in measures]
    lines = []
    for key, group in homes.group.items():
        if group == LEFT_OUT:
            continue
        line = {name: homes.row[key][name] for name in kept_columns}
        line.update({"Pilot code": code_of.get(key, ""), "Pilot group": group, "Opening answer": answers.get(key, "")})
        line.update({title: "yes" if key in did[m] else "no" for m, title in done})
        lines.append(line)
    write_table(os.path.join(options.out, "homes.csv"), kept_columns + ["Pilot code", "Pilot group"]
                + [title for _, title in done] + (["Opening answer"] if answer_column else []), lines)
    write_table(os.path.join(options.out, "rows-to-check.csv"), ["File", "Row", "Counted", "What to know"],
                [{"File": export.name, "Row": number, "Counted": "yes" if counted else "no", "What to know": note}
                 for export, (number, note, counted) in notes])
    write_text(os.path.join(options.out, "report.txt"), report)
    print(report)
    print("Saved in %s: report.txt, results.csv, homes.csv and rows-to-check.csv" % options.out)


if __name__ == "__main__":
    run(main)
