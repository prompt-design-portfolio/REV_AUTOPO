#!/usr/bin/env python3
"""Ranks homes by how likely they are to want windows, from three facts about the house.

    python3 score.py homes.csv

It uses the year built, the last sale date and the permit type. Nothing else, ever.
The score decides who is compared with whom, never what anyone is offered.
See README.md. Needs Python 3.8 or newer and nothing else.
"""

import configparser
import datetime
import hashlib
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
from tool_kit import (EXCEL_ERROR, Parser, Problem, count, keys_for, need_column, read_date,  # noqa: E402
                      read_table, run, stop_if, write_table)

FACTS = ["year built", "last sale date", "permit type"]
SECTIONS = ["weights", "year built", "years since last sale", "permit type", "tiers"]
NEW_COLUMNS = ["Rank", "Score", "Score tier"]
FOREVER = 9999

# Words in a column name that mean it is about a place, money or a person.
SENSITIVE = set(
    "neighborhood neighbourhood subdivision community district ward tract block census zip zipcode "
    "postal postcode county city town state latitude longitude lat lon lng school schools "
    "income wealth assessed assessment appraised appraisal value valuation market price amount tax "
    "taxes equity mortgage loan credit name names owner owners buyer seller resident occupant "
    "first surname age dob birth birthday gender sex race racial ethnic ethnicity religion "
    "nationality origin language marital married spouse children child kids family household "
    "disability veteran education occupation employer email mail phone telephone mobile cell".split())


def words_in(name):
    spaced = re.sub(r"([a-z])([A-Z])", r"\1 \2", name)
    return re.findall(r"[a-z]+", spaced.lower())


# --------------------------------------------------------------------------
# Settings
# --------------------------------------------------------------------------

def read_settings(path):
    parser = configparser.ConfigParser(delimiters=("=",), interpolation=None,
                                       inline_comment_prefixes=("#",))
    try:
        with open(path, encoding="utf-8-sig") as handle:
            parser.read_file(handle)
    except OSError as error:
        raise Problem("Could not open the settings %s: %s" % (path, error.strerror))
    except (configparser.Error, UnicodeDecodeError) as error:
        raise Problem("The settings file %s cannot be read:\n  %s\nUndo your last change to it, or take a "
                      "fresh copy of the file from GitHub." % (path, error))

    def wrong(text):
        return Problem("Nothing was made. In the settings file %s, %s" % (path, text))

    for section in parser.sections():
        if section not in SECTIONS:
            raise wrong("[%s] is not allowed. The score uses only the %s, the %s and the %s."
                        % ((section,) + tuple(FACTS)))
    settings = {}
    for section in SECTIONS:
        if section not in parser:
            raise wrong("the part [%s] is missing." % section)
        settings[section] = {}
        for name, text in parser[section].items():
            try:
                number = float(text)
            except ValueError:
                number = -1
            if not 0 <= number <= 100:
                raise wrong("[%s] %s must be a number from 0 to 100, not %r." % (section, name, text))
            settings[section][name] = number

    weights = settings["weights"]
    for name in weights:
        if name not in FACTS:
            raise wrong("[weights] has %r. The score uses only the %s, the %s and the %s."
                        % ((name,) + tuple(FACTS)))
    for name in FACTS:
        if name not in weights:
            raise wrong("[weights] has no line for %r. Use 0 to leave it out." % name)
    if not sum(weights.values()):
        raise wrong("every weight is 0.")
    if abs(sum(settings["tiers"].values()) - 100) > 0.01:
        raise wrong("the [tiers] must add up to 100.")
    for section, needed in (("year built", ["unknown"]), ("years since last sale", ["unknown"]),
                            ("permit type", ["other", "none"])):
        for name in needed:
            if name not in settings[section]:
                raise wrong("[%s] needs a line for %r." % (section, name))
    settings["tiers"] = {name.upper(): share for name, share in settings["tiers"].items()}
    settings["year built"] = _bands(settings["year built"], 0, "year built", wrong)
    settings["years since last sale"] = _bands(settings["years since last sale"], 0,
                                               "years since last sale", wrong)
    return settings


def _bands(lines, start, section, wrong):
    """{"to 1959": 60, "1960 on": 0, "unknown": 50} to ([(first, last, points)], points if unknown)."""
    bands = []
    for name, points in lines.items():
        if name == "unknown":
            continue
        match = re.match(r"(?:(\d+) )?to (\d+)\Z|(\d+) on\Z", name)
        if not match:
            raise wrong("[%s] %r should look like \"1960 to 1989\", \"to 1959\" or \"2010 on\"."
                        % (section, name))
        first = int(match.group(1) or match.group(3) or start)
        last = int(match.group(2) or FOREVER)
        bands.append((first, last, points))
    bands.sort()
    expected = start
    for first, last, _ in bands:
        if first != expected or last < first:
            raise wrong("[%s] has a gap or an overlap: a line should start at %d, not %d."
                        % (section, expected, first))
        expected = last + 1
    if expected != FOREVER + 1:
        raise wrong("[%s] needs a last line such as \"%d on\"." % (section, expected))
    return bands, lines["unknown"]


# --------------------------------------------------------------------------
# Points
# --------------------------------------------------------------------------

def _points(value, bands):
    lines, unknown = bands
    if value is None:
        return unknown
    return next(points for first, last, points in lines if first <= value <= last)


def year_built(text, today):
    if text in ("", "0", "0.0", "0000"):
        return None
    match = re.match(r"([12]\d{3})(?:\.0)?\Z", text)
    if not match or not 1600 <= int(match.group(1)) <= today.year + 1:
        raise ValueError("the year built %r is not a year. Write it like 1978, or leave it empty" % text)
    return int(match.group(1))


def years_since_sale(text, today):
    if text in ("", "0", "0.0"):
        return None
    if re.match(r"[12]\d{3}\Z", text):                         # only a year
        sold = datetime.date(int(text), 1, 1)
    else:
        try:
            sold = read_date(text)
        except ValueError as error:
            raise ValueError("the last sale date: %s" % error)
    if sold <= datetime.date(1900, 1, 1):                      # how many lists write "not known"
        return None
    if sold > today:
        raise ValueError("the last sale date %s is after %s" % (text, today))
    return today.year - sold.year - ((today.month, today.day) < (sold.month, sold.day))


def permit_points(text, lines):
    if not text:
        return lines["none"]
    plain = " ".join(re.findall(r"[a-z0-9]+", text.lower()))
    if plain in ("none", "n a", "na", "no permit"):
        return lines["none"]
    for word, points in lines.items():
        if word not in ("other", "none") and re.search(r"\b" + re.escape(word), plain):
            return points
    return lines["other"]


def score_row(row, columns, settings, today):
    built, sold, permit = (row[columns[fact]] for fact in FACTS)
    for text in (built, sold, permit):
        if EXCEL_ERROR.match(text):
            raise ValueError("a cell shows %s. Type the value in again or empty the cell" % text)
    points = {
        "year built": _points(year_built(built, today), settings["year built"]),
        "last sale date": _points(years_since_sale(sold, today), settings["years since last sale"]),
        "permit type": permit_points(permit, settings["permit type"]),
    }
    weights = settings["weights"]
    return round(sum(weights[f] * points[f] for f in FACTS) / sum(weights.values()), 1)


def main():
    parser = Parser("python3 score.py homes.csv", description="Ranks homes from the year built, the last sale "
                                                 "date and the permit type, and nothing else.")
    parser.add_argument("homes", help="the CSV file of homes")
    parser.add_argument("--out", default=os.path.join(HERE, "out", "scored.csv"), metavar="FILE",
                        help="the file to write (default: out/scored.csv beside this script)")
    parser.add_argument("--settings", default=os.path.join(HERE, "score-settings.ini"), metavar="FILE",
                        help="the weights (default: score-settings.ini beside this script)")
    parser.add_argument("--as-of", metavar="DATE", help="count years since the sale up to this day "
                        "(default: today). Give the same day to get the same scores again")
    options = parser.parse_args()
    try:
        today = read_date(options.as_of) if options.as_of else datetime.date.today()
    except ValueError as error:
        raise Problem("--as-of: %s" % error)

    if os.path.abspath(options.out) == os.path.abspath(options.homes):
        raise Problem("--out names your own list of homes. Give the new file another name.")
    settings = read_settings(options.settings)
    table = read_table(options.homes)
    columns = {fact: need_column(table, fact) for fact in FACTS}
    for name in NEW_COLUMNS:
        if any(name.lower() == column.lower() for column in table.columns):
            raise Problem("%s already has a column named %s. Use the file from before it was scored, "
                          "or take that column out." % (table.path, name))
    keys = keys_for(table)

    best, problems = {}, []
    for key, row in zip(keys, table.rows):
        try:
            score = score_row(row, columns, settings, today)
        except ValueError as error:
            problems.append("row %d: %s" % (row.number, error))
            continue
        best[key] = max(score, best.get(key, 0))               # one home, one score
    stop_if(problems, table.path)

    # Homes with equal scores go in a scrambled order that is the same every time. If they kept
    # the order of the file, a list sorted by ZIP would let the ZIP decide who comes first.
    order = sorted(best, key=lambda key: (-best[key], hashlib.sha256(key.encode()).hexdigest()))
    rank, tier = {}, {}
    for place, key in enumerate(order):
        before = order[place - 1] if place else None
        if before and best[before] == best[key]:
            rank[key], tier[key] = rank[before], tier[before]
            continue
        rank[key], upto = place + 1, 0
        for name, share in settings["tiers"].items():
            if share:
                tier[key] = name                               # the last one, if the shares fall a hair short of 100
            upto += share
            if share and place / len(order) * 100 < upto:
                break

    place = {key: number for number, key in enumerate(order)}
    pairs = sorted(zip(keys, table.rows), key=lambda pair: (place[pair[0]], sorted(pair[1].items())))
    for key, row in pairs:
        row.update({"Rank": rank[key], "Score": "%g" % best[key], "Score tier": tier[key]})
    write_table(options.out, table.columns + NEW_COLUMNS, [row for _, row in pairs])

    print("Scored %s, best first: %s" % (count(len(best), "home"), options.out))
    for name in settings["tiers"]:
        scores = [best[key] for key in best if tier[key] == name]
        if scores:
            print("  Tier %s: %s, scores %g to %g" % (name, count(len(scores), "home"),
                                                      min(scores), max(scores)))
    if len(table.rows) > len(best):
        print("\n%s in the file, because some homes have more than one row.\n"
              "Each home got its highest score on all of its rows." % count(len(table.rows), "row"))
    print("\nUsed: %s. Years since the sale were counted up to %s."
          % (", ".join(columns[fact] for fact in FACTS), today))
    unused = [name for name in table.columns if name not in columns.values()]
    sensitive = [name for name in unused if SENSITIVE.intersection(words_in(name))]
    if sensitive:
        print("\nYour file also has: %s.\nThe score never uses these, or anything else about the place, "
              "money or a person." % ", ".join(sensitive))
    others = [name for name in unused if name not in sensitive]
    if others:
        print("\nAlso not used in the score: %s." % ", ".join(others))
    print("\nThe address, with its ZIP or city, only shows which rows are the same home.")
    print("\nThe weights are a starting guess, to be fitted again on real results.\n"
          "The score never changes the offer. Every home gets the same offer.")


if __name__ == "__main__":
    run(main)
