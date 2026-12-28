"""What the pilot tools share: reading and writing CSV files, dates, and matching addresses.

Every tool must read an address the same way. That is why this is one file and not
a copy in each folder. Needs Python 3.8 or newer and nothing else.
"""

import argparse
import collections
import csv
import datetime
import io
import os
import re
import sys
import unicodedata


class Problem(Exception):
    """Something the person running a tool has to fix. Shown without a traceback."""


class Parser(argparse.ArgumentParser):
    """Reads what was typed. A mistake in it gets plain words and a command that works."""

    def __init__(self, example, **settings):
        super().__init__(**settings)
        self.example = example

    def error(self, message):
        sys.exit("\nNothing was made. Something in the command is missing or mistyped:\n  %s\n\n"
                 "A command that works looks like this, all on one line:\n  %s\n\n"
                 "A file name with spaces in it needs quotation marks around it. The README beside this\n"
                 "tool explains each part.\n" % (message, self.example))


def run(main):
    """Runs a tool. Problems become plain sentences, and odd letters never crash the window."""
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(errors="replace")
    try:
        main()
    except Problem as problem:
        sys.exit("\n%s\n" % problem)
    except PermissionError as error:
        sys.exit("\nCould not write %s. If it is open in Excel, close it and try again.\n"
                 % error.filename)
    except OSError as error:
        sys.exit("\nCould not read or write %s: %s.\nCheck that the folder exists and that the disk is "
                 "not full, then try again.\n" % (error.filename or "a file", error.strerror or error))
    except KeyboardInterrupt:
        sys.exit("\nStopped before it was done. Type the same command to start again.\n")


def stop_if(problems, path, limit=20):
    """Raises one Problem that lists every bad row, or does nothing when the list is empty."""
    if problems:
        shown = problems[:limit]
        if len(problems) > limit:
            shown.append("and %d more" % (len(problems) - limit))
        raise Problem("Nothing was made. Please fix these in %s:\n  %s"
                      % (path, "\n  ".join(shown)))


def count(number, one, many=None):
    """count(1, "home") is "1 home"; count(1200, "home") is "1,200 homes"."""
    return "{:,} {}".format(number, one if number == 1 else many or one + "s")


# --------------------------------------------------------------------------
# CSV files
# --------------------------------------------------------------------------

class Row(dict):
    """One row, column name to text. `number` is the row number Excel shows."""
    number = 0


Table = collections.namedtuple("Table", "path columns rows")


def _plain(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def _decode(path):
    try:
        with open(path, "rb") as handle:
            raw = handle.read()
    except FileNotFoundError:
        raise Problem("There is no file %s.\nCheck the spelling, and that the window is in the right folder. "
                      "It is now in:\n  %s" % (path, os.getcwd()))
    except OSError as error:
        if os.path.isdir(path):
            raise Problem("%s is a folder. Type the name of the CSV file inside it." % path)
        raise Problem("Could not open %s: %s.\nIf it is open in Excel, close it and try again."
                      % (path, error.strerror))
    if raw[:2] == b"PK" or raw[:4] == b"\xd0\xcf\x11\xe0":
        raise Problem("%s is an Excel workbook. Open it in Excel, choose File, Save As,\n"
                      "and pick the type \"CSV UTF-8 (Comma delimited)\"." % path)
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        text = raw.decode("utf-16", errors="replace")
    else:
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = raw.decode("cp1252", errors="replace")   # Excel's plain "CSV" on Windows
    if "\0" in text:
        raise Problem("%s is damaged or is not a CSV file. Save it again from Excel as CSV." % path)
    return text


def read_table(path):
    """Reads a CSV file saved by Excel or a CRM. Raises Problem and names the row if it is broken."""
    text = _decode(path)
    if not text.strip():
        raise Problem("%s is empty. Save it again from Excel as CSV, and check that it has rows." % path)
    skipped = 0
    named = re.match(r"sep=(.)\r?\n?", text, re.I)
    if named:
        separator, text, skipped = named.group(1), text[named.end():], 1
    else:
        first = re.sub(r'"[^"]*"', "", re.split(r"[\r\n]", text, maxsplit=1)[0])
        separator = max(",;\t", key=first.count)

    reader = csv.reader(io.StringIO(text, newline=""), delimiter=separator, strict=True)
    lines = []
    try:
        for cells in reader:
            # ="00001" is how some programs stop Excel from dropping the zeros
            lines.append([re.sub(r'\A="?([^"]*)"?\Z', r"\1", cell.strip()) for cell in cells])
    except csv.Error:
        raise Problem("%s: a quotation mark is out of place somewhere from row %d on. Look for a cell\n"
                      "with one \" in it, take the mark out and save the file again."
                      % (path, len(lines) + 1 + skipped))

    header = lines[0] if lines else []
    while header and not header[-1]:
        header.pop()
    if not header:
        raise Problem("%s: the first row must hold the column names. Delete any empty rows above them."
                      % path)
    if len(header) == 1 and any(sum(map(bool, cells)) > 1 for cells in lines[1:]):
        raise Problem("%s: the first row must hold the column names, but it only says %r.\nIf that is a "
                      "title, delete the rows above the column names and save the file again."
                      % (path, header[0]))
    names, seen = [], {}
    for position, name in enumerate(header, 1):
        name = name or "Column %d" % position
        same = _plain(name) or name
        if same in seen:
            raise Problem("%s: two columns have the same name, or the column %r is in it twice.\n"
                          "Rename one of them (columns %d and %d)." % (path, name, seen[same], position))
        seen[same] = position
        names.append(name)

    rows, problems = [], []
    for number, cells in enumerate(lines[1:], 2 + skipped):
        if not any(cells):
            continue
        if any(cells[len(names):]):
            problems.append("row %d has more cells than there are column names. A comma inside a "
                            "cell needs quotation marks around the cell" % number)
            continue
        row = Row(zip(names, cells + [""] * (len(names) - len(cells))))
        row.number = number
        rows.append(row)
    stop_if(problems, path)
    if not rows:
        raise Problem("%s has column names but no rows under them. Check that you saved the right file."
                      % path)
    return Table(path, names, rows)


def write_text(path, text, bom=False):
    """Writes the whole file or nothing, so a full disk or a crash cannot leave half a list."""
    folder = os.path.dirname(os.path.abspath(path))
    os.makedirs(folder, exist_ok=True)
    unfinished = path + ".part"
    with open(unfinished, "w", encoding="utf-8-sig" if bom else "utf-8", newline="") as handle:
        handle.write(text)
    try:
        os.replace(unfinished, path)
    except OSError:
        os.remove(unfinished)
        raise


def table_text(columns, rows):
    out = io.StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(columns)
    for row in rows:
        writer.writerow([row.get(column, "") for column in columns])
    return out.getvalue()


def write_table(path, columns, rows):
    """Writes a CSV file that Excel opens with its accents intact."""
    write_text(path, table_text(columns, rows), bom=True)


# --------------------------------------------------------------------------
# Columns
# --------------------------------------------------------------------------

# The first name in each list that a file has is the one used.
COLUMN_NAMES = {
    "address": ["address", "street address", "property address", "site address", "premise address",
                "service address", "home address", "address 1", "address line 1", "street",
                "install address", "job address", "full address"],
    "unit": ["unit", "apt", "apartment", "unit number", "address 2", "address line 2", "suite"],
    "city": ["city", "town", "property city", "site city"],
    "state": ["state", "st", "property state", "site state"],
    "zip": ["zip", "zip code", "zipcode", "postal code", "zip5", "property zip", "site zip"],
    "county": ["county", "county name", "jurisdiction"],
    "tier": ["score tier", "tier"],
    "group": ["group", "assigned group", "pilot group"],
    "code": ["code", "gift code", "household code", "c"],
    "year built": ["year built", "yr built", "built", "built year", "year of construction"],
    "last sale date": ["last sale date", "last sale", "sale date", "last sold", "last sold date",
                       "transfer date", "last transfer date"],
    "permit type": ["permit type", "permit", "last permit type", "type of permit"],
    "email": ["email", "email address", "e-mail"],
}


def find_column(columns, field):
    """The column that holds `field`, by any of its usual names, or None."""
    have = {_plain(name): name for name in columns}
    for name in COLUMN_NAMES.get(field, [field]):
        if _plain(name) in have:
            return have[_plain(name)]
    return None


def need_column(table, field):
    found = find_column(table.columns, field)
    if not found:
        raise Problem("%s has no column for the %s. Open the file and name that column \"%s\".\nThe columns in it are: %s"
                      % (table.path, field, field.capitalize(), ", ".join(table.columns)))
    return found


def address_columns(columns):
    return {field: find_column(columns, field) for field in ("address", "unit", "city", "state", "zip")}


# --------------------------------------------------------------------------
# Dates
# --------------------------------------------------------------------------

MONTHS = {name: number for number, name in enumerate(
    "jan feb mar apr may jun jul aug sep oct nov dec".split(), 1)}


def read_date(text):
    """A date as Excel, a county or a CRM writes it. US order: month first. Raises ValueError."""
    try:
        return _date(text.strip())
    except (ValueError, OverflowError):
        raise ValueError("%r is not a date. Write it like 2019-03-04, or month first like 3/4/2019" % text)


def _date(text):
    if re.match(r"\d{5}(\.\d+)?\Z", text):                    # Excel's own day number
        return datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(text)))
    match = re.match(r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?![\d/-])|(\d{4})(\d\d)(\d\d)\Z", text)
    if match:
        year, month, day = [int(part) for part in match.groups() if part]
        return datetime.date(year, month, day)
    match = re.match(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d\d)(?!\d)", text)
    if match:
        month, day, year = match.groups()
        return datetime.date(_full_year(year), int(month), int(day))
    match = re.match(r"(\d{1,2})[- ]([A-Za-z]{3})[a-z]*\.?[- ,]+(\d{4}|\d\d)(?!\d)", text)
    if match:
        day, month, year = match.groups()
    else:
        match = re.match(r"([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})(?!\d)", text)
        if not match:
            raise ValueError
        month, day, year = match.groups()
    if month.lower() not in MONTHS:
        raise ValueError
    return datetime.date(_full_year(year), MONTHS[month.lower()], int(day))


def _full_year(text):
    year = int(text)
    if len(text) == 4:
        return year
    this_year = datetime.date.today().year
    return 2000 + year if 2000 + year <= this_year + 1 else 1900 + year


# --------------------------------------------------------------------------
# Addresses
# --------------------------------------------------------------------------

def _pairs(text):
    return dict(pair.split(":") for pair in text.split())


# Long forms and variants to the short form the Postal Service uses.
SHORT = _pairs(
    "ALLEY:ALY AVENUE:AVE AV:AVE AVEN:AVE BEND:BND BOULEVARD:BLVD BLV:BLVD BRANCH:BR BRIDGE:BRG "
    "BROOK:BRK CENTER:CTR CENTRE:CTR CIRCLE:CIR CIRC:CIR CORNER:COR COURT:CT CRT:CT COVE:CV "
    "CREEK:CRK CRESCENT:CRES CROSSING:XING DRIVE:DR DRV:DR ESTATES:ESTS EXPRESSWAY:EXPY "
    "EXTENSION:EXT FERRY:FRY FIELD:FLD FIELDS:FLDS FOREST:FRST FORT:FT GARDEN:GDN GARDENS:GDNS "
    "GATEWAY:GTWY GLEN:GLN GREEN:GRN GROVE:GRV HARBOR:HBR HEIGHTS:HTS HIGHWAY:HWY HILL:HL "
    "HILLS:HLS HOLLOW:HOLW ISLAND:IS JUNCTION:JCT KNOLL:KNL LAKE:LK LANDING:LNDG LANE:LN LA:LN "
    "MANOR:MNR MEADOW:MDW MEADOWS:MDWS MILL:ML MOUNT:MT MOUNTAIN:MTN ORCHARD:ORCH PARKWAY:PKWY "
    "PKY:PKWY PLACE:PL PLAZA:PLZ POINT:PT RIDGE:RDG RIVER:RIV ROAD:RD ROUTE:RTE RT:RTE SAINT:ST "
    "SHORE:SHR SPRING:SPG SPRINGS:SPGS SQUARE:SQ STATION:STA STREET:ST STR:ST STRT:ST SUMMIT:SMT "
    "TERRACE:TER TERR:TER TRACE:TRCE TRAIL:TRL TURNPIKE:TPKE VALLEY:VLY VIEW:VW VILLAGE:VLG "
    "VISTA:VIS WY:WAY "
    "NORTH:N SOUTH:S EAST:E WEST:W NORTHEAST:NE NORTHWEST:NW SOUTHEAST:SE SOUTHWEST:SW "
    "FIRST:1ST SECOND:2ND THIRD:3RD FOURTH:4TH FIFTH:5TH SIXTH:6TH SEVENTH:7TH EIGHTH:8TH "
    "NINTH:9TH TENTH:10TH ELEVENTH:11TH TWELFTH:12TH")
UNIT_WORDS = {"APT", "APARTMENT", "UNIT", "STE", "SUITE", "NO", "RM", "ROOM"}
STATES = _pairs(
    "ALABAMA:AL ALASKA:AK ARIZONA:AZ ARKANSAS:AR CALIFORNIA:CA COLORADO:CO CONNECTICUT:CT "
    "DELAWARE:DE DISTRICTOFCOLUMBIA:DC FLORIDA:FL GEORGIA:GA HAWAII:HI IDAHO:ID ILLINOIS:IL "
    "INDIANA:IN IOWA:IA KANSAS:KS KENTUCKY:KY LOUISIANA:LA MAINE:ME MARYLAND:MD MASSACHUSETTS:MA "
    "MICHIGAN:MI MINNESOTA:MN MISSISSIPPI:MS MISSOURI:MO MONTANA:MT NEBRASKA:NE NEVADA:NV "
    "NEWHAMPSHIRE:NH NEWJERSEY:NJ NEWMEXICO:NM NEWYORK:NY NORTHCAROLINA:NC NORTHDAKOTA:ND OHIO:OH "
    "OKLAHOMA:OK OREGON:OR PENNSYLVANIA:PA RHODEISLAND:RI SOUTHCAROLINA:SC SOUTHDAKOTA:SD "
    "TENNESSEE:TN TEXAS:TX UTAH:UT VERMONT:VT VIRGINIA:VA WASHINGTON:WA WESTVIRGINIA:WV "
    "WISCONSIN:WI WYOMING:WY")
WHOLE_ADDRESS = re.compile(r"(.+),\s*([^,]+),\s*([A-Za-z][A-Za-z. ]+?),?\s+(\d{5}(?:-?\d{4})?)"
                           r"(?:,?\s*(?:USA|US|United States))?\s*\Z", re.I)
EXCEL_ERROR = re.compile(r"#(N/A|REF!|VALUE!|NAME\?|NULL!|DIV/0!|NUM!|#+)", re.I)


def _words(text):
    text = unicodedata.normalize("NFKD", text)
    text = "".join(letter for letter in text if not unicodedata.combining(letter)).upper()
    text = re.sub(r"[.'\u2018\u2019`]", "", text).replace("#", " UNIT ")
    return [SHORT.get(word, word) for word in re.findall(r"[A-Z0-9]+", text)]


def _street_and_unit(text):
    words = _words(text)
    if words and words[0].isdigit():
        words[0] = words[0].lstrip("0") or "0"
    for i, word in enumerate(words):
        if i >= 2 and word in UNIT_WORDS:
            return " ".join(words[:i]), "".join(w for w in words[i:] if w not in UNIT_WORDS)
    return " ".join(words), ""


def street_key(text):
    """The street line in one agreed spelling: "12 North Example Lane, Apt 3" is "12 N EXAMPLE LN UNIT 3"."""
    street, unit = _street_and_unit(text)
    return street + (" UNIT " + unit if unit else "")


def same_words(text):
    """A county or city name in one agreed spelling, for comparing."""
    return re.sub(r" (COUNTY|CO|CNTY)\Z", "", " ".join(_words(text)))


Home = collections.namedtuple("Home", "street city state zip")


def read_home(row, columns):
    """The address in a row, in one agreed spelling. Parts that are missing are "". Raises ValueError."""
    parts = {field: row[name] if name else "" for field, name in columns.items()}
    for text in parts.values():
        if EXCEL_ERROR.match(text):
            raise ValueError("has %s where part of the address should be. Type the address in again" % text)
    whole = WHOLE_ADDRESS.match(parts["address"])
    if whole:
        parts["address"] = whole.group(1)
        for field, text in zip(("city", "state", "zip"), whole.groups()[1:]):
            parts[field] = parts[field] or text
    street, unit = _street_and_unit(parts["address"])
    own_unit = "".join(word for word in _words(re.sub(r"\.0\Z", "", parts["unit"])) if word not in UNIT_WORDS)
    if unit and own_unit and unit != own_unit:
        raise ValueError("has two different unit numbers, one in the address and one in its own column")
    unit = unit or own_unit
    zip_code = parts["zip"]
    if zip_code:
        match = re.match(r"(\d{3,5})(?:\.0)?(?:-\d{0,4})?\Z|(\d{5})\d{4}\Z", zip_code)
        if not match:
            raise ValueError("has a ZIP code that is not 5 digits: %s" % zip_code)
        zip_code = (match.group(1) or match.group(2)).zfill(5)        # Excel drops leading zeros
    state = re.sub(r"[^A-Z]", "", parts["state"].upper())
    return Home(street + (" UNIT " + unit if street and unit else ""), same_words(parts["city"]),
                STATES.get(state, state), zip_code)


def key_of(home):
    """One text per household. Raises ValueError if the address is not complete enough."""
    if not home.street:
        raise ValueError("has no street address")
    if not re.search(r"\d", home.street):
        raise ValueError("has no house number. Add it, or take the row out")
    if home.zip:
        return "%s|%s" % (home.street, home.zip)
    if home.city:
        return "%s|%s|%s" % (home.street, home.city, home.state)
    raise ValueError("needs a ZIP code or a city, because many towns have the same street names")


def home_key(row, columns):
    return key_of(read_home(row, columns))


def keys_for(table):
    """The household key of every row, in order. Raises Problem and names every row it cannot read."""
    need_column(table, "address")
    columns = address_columns(table.columns)
    keys, problems = [], []
    for row in table.rows:
        try:
            keys.append(home_key(row, columns))
        except ValueError as error:
            problems.append("row %d %s" % (row.number, error))
    stop_if(problems, table.path)
    return keys


# --------------------------------------------------------------------------
# The groups of the pilot
# --------------------------------------------------------------------------

CARD_ONLY, CARD_EMAIL, NO_CONTACT = "card only", "card plus email", "no contact"
LEFT_OUT = "not in pilot"
GROUPS = [CARD_ONLY, CARD_EMAIL, NO_CONTACT]


def groups_for(table):
    """The group of every row, in order. Raises Problem for a group that is not one of the four."""
    column = need_column(table, "group")
    known = {_plain(name): name for name in GROUPS + [LEFT_OUT]}
    problems = ["row %d: the group %r is not one of: %s"
                % (row.number, row[column], ", ".join(GROUPS + [LEFT_OUT]))
                for row in table.rows if _plain(row[column]) not in known]
    stop_if(problems, table.path)
    return [known[_plain(row[column])] for row in table.rows]
