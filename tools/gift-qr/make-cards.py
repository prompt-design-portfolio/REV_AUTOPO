#!/usr/bin/env python3
"""Gives every home its own secret code, and makes the QR code and links for it.

    python3 make-cards.py https://example.com/ assignment.csv --drop drop1

Writes cards.csv and one QR code per home, and keeps a code book so that a home has the
same code next time. See README.md. Needs Python 3.8 or newer and nothing else.
"""

import importlib.util
import os
import re
import secrets
import sys
from urllib.parse import parse_qsl, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
from tool_kit import (CARD_EMAIL, CARD_ONLY, LEFT_OUT, NO_CONTACT, Parser, Problem,  # noqa: E402
                      address_columns, count, find_column, groups_for, keys_for, need_column, read_table,
                      run, stop_if, write_table)

_spec = importlib.util.spec_from_file_location("make_qr", os.path.join(HERE, "make-qr.py"))
make_qr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(make_qr)

# Left out because they look alike: 0 O, 1 I L, 2 Z, 5 S, 8 B, 6 G, U V. Left out so that no code
# spells a word or looks like a number to Excel: A E. A code starts with a letter for the same reason.
LETTERS = "CDFHJKMNPQRTVWXY"
SIGNS = LETTERS + "34679"
LENGTH = 10                                     # more than 12 million million different codes

NEW_COLUMNS = ["Code", "QR file", "Card link", "Email link"]
BOOK_FIELDS = ["address", "unit", "city", "state", "zip"]


def new_code(taken):
    while True:
        code = secrets.choice(LETTERS) + "".join(secrets.choice(SIGNS) for _ in range(LENGTH - 1))
        if code not in taken:
            taken.add(code)
            return code


def read_book(path):
    """The code book as ({home: code}, its rows)."""
    table = read_table(path)
    column = need_column(table, "code")
    codes, code_rows, home_rows, problems = {}, {}, {}, []
    for key, row in zip(keys_for(table), table.rows):
        code = row[column]
        wrong = "is kept for trying things out, never for a home" if code.upper() == "TEST" else \
            make_qr.check_code(code)
        if wrong:
            problems.append("row %d: the code %r %s" % (row.number, code, wrong))
            continue
        for seen, name, what in ((code_rows, code.upper(), "code"), (home_rows, key, "address")):
            if name in seen:
                problems.append("rows %d and %d have the same %s" % (seen[name], row.number, what))
            seen.setdefault(name, row.number)
        codes[key] = code
    stop_if(problems, path)
    book = []
    columns = address_columns(table.columns)
    for row in table.rows:
        entry = {"Code": row[column]}
        entry.update({f.capitalize(): row[columns[f]] if columns[f] else "" for f in BOOK_FIELDS})
        book.append(entry)
    return codes, book


def check_label(text, name):
    if text is not None and not re.match(r"[A-Za-z0-9-]{1,20}\Z", text):
        raise Problem("The %s may only have letters, digits and hyphens, up to 20: %r" % (name, text))


def main():
    parser = Parser(
        "python3 make-cards.py https://example.com/ assignment.csv --drop drop1",
        description="Makes one secret code, QR code, card link and email link for each home.")
    parser.add_argument("link", help="the page's address, for example https://example.com/")
    parser.add_argument("homes", help="the CSV file of homes, best the assignment file from the split tool")
    parser.add_argument("--drop", metavar="NAME", help="the mail drop, for example drop1")
    parser.add_argument("--version", metavar="NAME", help="the page version, for example b")
    parser.add_argument("--out", metavar="FOLDER", default=os.path.join(HERE, "out-cards"),
                        help="where to put the files (default: out-cards/ beside this script)")
    parser.add_argument("--book", metavar="FILE",
                        help="the code book (default: code-book.csv beside the file of homes)")
    options = parser.parse_args()
    book_path = options.book or os.path.join(os.path.dirname(os.path.abspath(options.homes)),
                                             "code-book.csv")
    cards_path = os.path.join(options.out, "cards.csv")
    qr_folder = os.path.join(options.out, "qr")

    # Check everything before making anything.
    check_label(options.drop, "drop")
    check_label(options.version, "version")
    prefix = make_qr.check_base_link(options.link)
    for name, _ in parse_qsl(urlsplit(options.link).query, keep_blank_values=True):
        if name in ("ch", "d", "v"):
            raise Problem("Leave %s= out of the address. This tool adds it: use --drop for the drop and "
                          "--version for the version." % name)
    ending = "".join("&%s=%s" % (name, text) for name, text in
                     (("d", options.drop), ("v", options.version)) if text)

    table = read_table(options.homes)
    for name in table.columns:
        if name.lower() in [new.lower() for new in NEW_COLUMNS]:
            raise Problem("%s already has a column named %s. Use the file from before the cards were made, "
                          "or take that column out." % (table.path, name))
    keys = keys_for(table)
    groups = groups_for(table) if find_column(table.columns, "group") else [None] * len(keys)

    cards, first, repeats, problems = [], {}, [], []
    for key, group, row in zip(keys, groups, table.rows):
        if key in first:
            if first[key][1] != group:
                problems.append("rows %d and %d are the same address in different groups"
                                % (first[key][0], row.number))
            repeats.append((first[key][0], row.number))
            continue
        first[key] = (row.number, group)
        if group in (None, CARD_ONLY, CARD_EMAIL):
            cards.append((key, group, row))
    stop_if(problems, table.path)
    if not cards:
        raise Problem("Nothing was made: no home in %s is in a group that gets a card." % table.path)

    codes, book = {}, []
    if os.path.exists(book_path):
        codes, book = read_book(book_path)
    elif os.path.exists(cards_path):
        raise Problem("There are cards from an earlier run in %s, but their code book is missing:\n  %s\n"
                      "New codes would not match cards that are already printed, so nothing was made.\n"
                      "Put the code book back, or point to it with --book. For a fresh start, use another\n"
                      "folder with --out." % (options.out, book_path))
    longest = max([len(code) for code in codes.values()] + [LENGTH])
    try:
        make_qr._smallest_version(len(prefix + "&ch=mail" + ending) + longest)
    except ValueError as error:
        raise Problem("Nothing was made: %s. Use a shorter address." % error)

    known = sum(key in codes for key, _, _ in cards)
    taken = {code.upper() for code in codes.values()}
    columns = address_columns(table.columns)
    for key, _, row in cards:
        if key not in codes:
            codes[key] = new_code(taken)
            entry = {"Code": codes[key]}
            entry.update({f.capitalize(): row[columns[f]] if columns[f] else "" for f in BOOK_FIELDS})
            book.append(entry)
    # The book comes first. If anything stops the run after this, the codes are not lost.
    write_table(book_path, ["Code"] + [f.capitalize() for f in BOOK_FIELDS], book)

    os.makedirs(qr_folder, exist_ok=True)
    replaced = 0
    for done, (key, group, row) in enumerate(cards, 1):
        code = codes[key]
        row["Code"] = code
        row["QR file"] = "qr-%s.svg" % code
        row["Card link"] = prefix + code + "&ch=mail" + ending
        row["Email link"] = "" if group == CARD_ONLY else prefix + code + "&ch=email" + ending
        replaced += make_qr.write_svg(os.path.join(qr_folder, row["QR file"]), "", row["Card link"])
        if done % 1000 == 0 and done < len(cards):
            print("%d of %d" % (done, len(cards)), flush=True)
    write_table(cards_path, table.columns + NEW_COLUMNS, [row for _, _, row in cards])

    print("Made %s: %s" % (count(len(cards), "card"), cards_path))
    print("The QR codes are in %s" % qr_folder)
    print("The first one opens %s" % cards[0][2]["Card link"])
    print("\n%s and %s. The code book is %s\nKeep a copy of it somewhere safe and private. Without it, "
          "a new run gives new codes."
          % (count(len(cards) - known, "new code"), "%d from the code book" % known, book_path))
    skipped = [group for _, group in first.values() if group in (NO_CONTACT, LEFT_OUT)]
    if skipped:
        print("\nNo code or card was made for %s: %d in %s, %d %s."
              % (count(len(skipped), "home"), skipped.count(NO_CONTACT), NO_CONTACT,
                 skipped.count(LEFT_OUT), LEFT_OUT))
    if CARD_ONLY in groups:
        print("Homes in %s have no email link, because an email would move them to the other group."
              % CARD_ONLY)
    if repeats:
        print("\nThese rows are the same home. It gets one card, with the details of the first row:")
        for numbers in repeats[:20]:
            print("  rows %d and %d" % numbers)
        if len(repeats) > 20:
            print("  and %d more" % (len(repeats) - 20))
    if replaced:
        print("\n%s took the place of one with the same name that opened a different address.\n"
              "To keep both sets, use another folder: --out out-drop2" % count(replaced, "QR file"))
    made = {row["QR file"] for _, _, row in cards}
    older = [name for name in os.listdir(qr_folder) if name.lower().endswith(".svg") and name not in made]
    if older:
        print("\nThe folder also holds %s from an earlier run that %s not in cards.csv.\nRemove %s before "
              "you send the folder to the printer."
              % (count(len(older), "QR file"), "is" if len(older) == 1 else "are",
                 "it" if len(older) == 1 else "them"))


if __name__ == "__main__":
    run(main)
