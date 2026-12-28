#!/usr/bin/env python3
"""Puts homes at random into card only, card plus email, or no contact.

    python3 split.py scored.csv --card-only 1000 --card-email 1000 --no-contact 1000

Writes the assignment file that everything else in the pilot is matched against.
The same homes with the same seed always give the same answer, whatever the row order.
See README.md. Needs Python 3.8 or newer and nothing else.
"""

import argparse
import collections
import hashlib
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
from tool_kit import (CARD_EMAIL, CARD_ONLY, GROUPS, LEFT_OUT, NO_CONTACT, Parser,  # noqa: E402
                      Problem, address_columns, count, find_column, keys_for, need_column, read_home,
                      read_table, run, same_words, stop_if, table_text, write_text)

DEFAULT_SEED = "2026"


def _number(text):
    """A whole number that depends only on the text, on every computer."""
    return int(hashlib.sha256(text.encode("utf-8")).hexdigest(), 16)


def share_out(rows, sizes, chance):
    """How many homes of each row (a county and tier) go to each size (a group).

    Both sets of totals come out exact, and every number is within one of its exact fair share.
    Fractions are settled by chance, weighted so that every home has the same odds of each group.
    """
    total = sum(rows)
    assert total == sum(sizes)
    table = [[row * size // total for size in sizes] for row in rows]
    # What is left of each fair share after rounding down, in parts of `total`.
    left = {(i, j): row * size % total for i, row in enumerate(rows)
            for j, size in enumerate(sizes) if row * size % total}
    while left:
        # Every row and column of the leftovers adds up to a whole number, so a path that
        # goes along a row, down a column, along a row... always comes back to where it was.
        node, came_from, path, seen = ("row", min(left)[0]), None, [], {}
        while node not in seen:
            seen[node] = len(path)
            kind = 0 if node[0] == "row" else 1
            cell = min(c for c in left if c[kind] == node[1] and c != came_from)
            path.append(cell)
            came_from = cell
            node = ("column", cell[1]) if kind == 0 else ("row", cell[0])
        ring = path[seen[node]:]
        # Raise every other cell of the ring and lower the rest: all totals stay the same.
        up, down = ring[0::2], ring[1::2]
        one_way = min([total - left[c] for c in up] + [left[c] for c in down])
        other_way = min([left[c] for c in up] + [total - left[c] for c in down])
        step = one_way if chance.random() * (one_way + other_way) < other_way else -other_way
        for cells, change in ((up, step), (down, -step)):
            for cell in cells:
                left[cell] += change
                if left[cell] in (0, total):
                    table[cell[0]][cell[1]] += left[cell] // total
                    del left[cell]
    return table


def assign(homes, sizes, seed):
    """{home: (county, tier)} and group sizes to {home: group}."""
    names = list(sizes)
    strata = collections.defaultdict(list)
    for key, stratum in homes.items():
        strata[stratum].append(key)
    order = sorted(strata)
    table = share_out([len(strata[s]) for s in order], [sizes[name] for name in names],
                      random.Random(_number("rounding|%s" % seed)))
    groups = {}
    for stratum, numbers in zip(order, table):
        shuffled = iter(sorted(strata[stratum], key=lambda key: (_number("%s|%s" % (seed, key)), key)))
        for name, number in zip(names, numbers):
            for _ in range(number):
                groups[next(shuffled)] = name
    return groups


def _home_strata(table, keys):
    """{home: (county, tier)} plus the way to write each county. Raises Problem for bad rows."""
    county, tier = need_column(table, "county"), need_column(table, "tier")
    homes, first_row, spelling, problems = {}, {}, {}, []
    for key, row in zip(keys, table.rows):
        stratum = (same_words(row[county]), row[tier].upper())
        if not all(stratum):
            problems.append("row %d has no %s" % (row.number, "tier" if stratum[0] else "county"))
            continue
        spelling[stratum[0]] = min(row[county], spelling.get(stratum[0], row[county]))
        if homes.setdefault(key, stratum) != stratum:
            problems.append("rows %d and %d are the same address but have a different county or tier. "
                            "Make them the same" % (first_row[key], row.number))
        first_row.setdefault(key, row.number)
    stop_if(problems, table.path)
    return homes, spelling


def _balance(homes, groups, spelling, names):
    """A plain table: how many homes of each county and tier are in each group."""
    cells = collections.Counter((homes[key], group) for key, group in groups.items())
    lines = ["%-26s %-5s" % ("County", "Tier") + "".join("%17s" % name for name in names)]
    for county, tier in sorted(set(homes.values())):
        lines.append("%-26s %-5s" % (spelling[county][:26], tier[:5])
                     + "".join("%17s" % "{:,}".format(cells[(county, tier), name]) for name in names))
    totals = collections.Counter(groups.values())
    lines.append("%-32s" % "All" + "".join("%17s" % "{:,}".format(totals[name]) for name in names))
    return "\n".join(lines)


def _same_street_two_zips(table):
    """Rows with one street and city but two ZIP codes, or one ZIP and none. Often it is one home."""
    columns = address_columns(table.columns)
    found = collections.defaultdict(dict)
    for row in table.rows:
        home = read_home(row, columns)
        if home.city:
            found[home.street, home.city, home.state].setdefault(home.zip, row.number)
    return [sorted(rows.values()) for rows in found.values() if len(rows) > 1]


def _size(text):
    try:
        number = int(text.replace(",", ""))
    except ValueError:
        number = -1
    if number < 0:
        raise argparse.ArgumentTypeError("a group size must be a whole number, not %r" % text)
    return number


def main():
    parser = Parser("python3 split.py scored.csv --card-only 1000 --card-email 1000 --no-contact 1000",
                    description="Puts homes at random into the groups of the pilot.")
    parser.add_argument("homes", help="the CSV file of homes, with a county and a score tier")
    parser.add_argument("--card-only", type=_size, required=True, metavar="HOMES",
                        help="how many homes get a card")
    parser.add_argument("--card-email", type=_size, required=True, metavar="HOMES",
                        help="how many homes get a card and an email")
    parser.add_argument("--no-contact", type=_size, required=True, metavar="HOMES",
                        help="how many homes get nothing, for comparison")
    parser.add_argument("--seed", default=DEFAULT_SEED, metavar="WORD",
                        help="any number or word. The same one gives the same answer (default: %(default)s)")
    parser.add_argument("--out", default=os.path.join(HERE, "out", "assignment.csv"), metavar="FILE",
                        help="the file to write (default: out/assignment.csv beside this script)")
    options = parser.parse_args()

    table = read_table(options.homes)
    old = find_column(table.columns, "group")
    if old:
        raise Problem("%s already has a column named %s. Use the file from before it was split, "
                      "or take that column out." % (table.path, old))
    keys = keys_for(table)
    homes, spelling = _home_strata(table, keys)

    sizes = {CARD_ONLY: options.card_only, CARD_EMAIL: options.card_email, NO_CONTACT: options.no_contact}
    wanted = sum(sizes.values())
    if not wanted:
        raise Problem("Nothing was made. Give at least one group some homes.")
    if wanted > len(homes):
        raise Problem("Nothing was made. The groups add up to %s, but there are only %s in %s.\n"
                      "Make the groups smaller or add homes."
                      % (count(wanted, "home"), "{:,}".format(len(homes)), table.path))
    sizes[LEFT_OUT] = len(homes) - wanted
    groups = assign(homes, sizes, options.seed)
    names = GROUPS + ([LEFT_OUT] if sizes[LEFT_OUT] else [])

    for key, row in zip(keys, table.rows):
        row["Group"] = groups[key]
    text = table_text(table.columns + ["Group"], table.rows)
    if os.path.exists(options.out):
        with open(options.out, encoding="utf-8-sig", newline="") as handle:
            if handle.read() != text:
                raise Problem("%s already holds a different split. If those cards are mailed, replacing it "
                              "would\nruin the results, so nothing was changed. Use another name with --out, "
                              "or move\nthe old file away first." % options.out)
    write_text(options.out, text, bom=True)

    counties = len({county for county, _ in homes.values()})
    tiers = len({tier for _, tier in homes.values()})
    balance = _balance(homes, groups, spelling, names)
    with open(options.homes, "rb") as handle:
        fingerprint = hashlib.sha256(handle.read()).hexdigest()
    record = os.path.splitext(options.out)[0] + "-record.txt"
    write_text(record, "\n".join([
        "How this split was made. Keep it with the assignment file.", "",
        "Homes file: %s" % os.path.basename(options.homes),
        "Its SHA-256 fingerprint: %s" % fingerprint,
        "Seed: %s" % options.seed]
        + ["%s: %s" % (name.capitalize(), count(sizes[name], "home")) for name in names]
        + ["", balance, ""]))

    print("Split %s from %s and %s: %s\n" % (count(len(homes), "home"), count(counties, "county", "counties"),
                                             count(tiers, "score tier"), options.out))
    print(balance)
    print("\nSeed: %s. How it was made is in %s" % (options.seed, record))
    if sizes[LEFT_OUT]:
        print("\n%s did not fit in the groups and %s marked \"%s\". They were picked at\nrandom too. "
              "Do not mail them." % (count(sizes[LEFT_OUT], "home"),
                                     "is" if sizes[LEFT_OUT] == 1 else "are", LEFT_OUT))
    if len(table.rows) > len(homes):
        print("\n%s in the file, because some homes have more than one row. Rows for the same\naddress "
              "are always in the same group, and count as one home." % count(len(table.rows), "row"))
    email = find_column(table.columns, "email")
    if email and sizes[CARD_EMAIL]:
        has = {key for key, row in zip(keys, table.rows) if "@" in row[email]}
        without = sum(group == CARD_EMAIL and key not in has for key, group in groups.items())
        if without:
            print("\nCheck: %d of the %d homes in %s have no email address, so they only get\na card. That "
                  "hides part of what the email does. To avoid it, split only homes that have one."
                  % (without, sizes[CARD_EMAIL], CARD_EMAIL))
    pairs = _same_street_two_zips(table)
    if pairs:
        print("\nCheck: these rows have the same street and city but not the same ZIP code, so they\n"
              "count as different homes. If a ZIP is missing or mistyped, fix it and split again:")
        for numbers in pairs[:20]:
            print("  rows %s" % " and ".join(map(str, numbers)))
        if len(pairs) > 20:
            print("  and %d more" % (len(pairs) - 20))


if __name__ == "__main__":
    run(main)
