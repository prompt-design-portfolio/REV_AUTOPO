#!/usr/bin/env python3
"""Makes print-quality QR codes for the gift postcard, one SVG file per gift code.

    python3 make-qr.py https://example.com/gift/ codes.txt

codes.txt holds one gift code per line. The files are written to out/ beside
this script. Needs Python 3.8 or newer and nothing else. See README.md.

Each QR code follows ISO/IEC 18004: byte mode, error correction level M,
versions 1 to 10, with the best of the eight masks chosen by penalty score.
"""

import os
import re
import sys
from urllib.parse import parse_qsl, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
from tool_kit import Parser, Problem, run  # noqa: E402

NAVY = "#002d61"
WHITE = "#ffffff"
QUIET_ZONE = 4            # modules of white on every side, required by the standard
PRINT_INCHES = 1.25       # size the picture opens at, white border included
MAX_CODE_LENGTH = 40
CODE_PATTERN = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\Z")


# --------------------------------------------------------------------------
# QR encoder
# --------------------------------------------------------------------------

# Level M, by version: (error correction bytes per block, data bytes in each block)
BLOCKS_M = {
    1: (10, [16]),
    2: (16, [28]),
    3: (26, [44]),
    4: (18, [32] * 2),
    5: (24, [43] * 2),
    6: (16, [27] * 4),
    7: (18, [31] * 4),
    8: (22, [38] * 2 + [39] * 2),
    9: (22, [36] * 3 + [37] * 2),
    10: (26, [43] * 4 + [44]),
}

ALIGNMENT = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
}

LEVEL_M_BITS = 0b00

MASKS = [
    lambda r, c: (r + c) % 2 == 0,
    lambda r, c: r % 2 == 0,
    lambda r, c: c % 3 == 0,
    lambda r, c: (r + c) % 3 == 0,
    lambda r, c: (r // 2 + c // 3) % 2 == 0,
    lambda r, c: (r * c) % 2 + (r * c) % 3 == 0,
    lambda r, c: ((r * c) % 2 + (r * c) % 3) % 2 == 0,
    lambda r, c: ((r + c) % 2 + (r * c) % 3) % 2 == 0,
]


def _field_tables():
    """Powers and logarithms in GF(256) with the QR polynomial x^8+x^4+x^3+x^2+1."""
    exp, log = [0] * 512, [0] * 256
    value = 1
    for power in range(255):
        exp[power] = value
        log[value] = power
        value <<= 1
        if value & 0x100:
            value ^= 0x11D
    for power in range(255, 512):
        exp[power] = exp[power - 255]
    return exp, log


EXP, LOG = _field_tables()


def _multiply(a, b):
    return EXP[LOG[a] + LOG[b]] if a and b else 0


def _error_correction(data, count):
    """Reed-Solomon remainder: `count` error correction bytes for one block."""
    generator = [1]
    for power in range(count):
        longer = generator + [0]
        for i, coefficient in enumerate(generator):
            longer[i + 1] ^= _multiply(coefficient, EXP[power])
        generator = longer
    remainder = [0] * count
    for byte in data:
        factor = byte ^ remainder[0]
        remainder = remainder[1:] + [0]
        for i in range(count):
            remainder[i] ^= _multiply(generator[i + 1], factor)
    return remainder


def _length_bits(version):
    return 8 if version < 10 else 16


def _capacity(version):
    """How many bytes of text fit in a version at level M."""
    return (sum(BLOCKS_M[version][1]) * 8 - 4 - _length_bits(version)) // 8


def _smallest_version(length):
    for version in BLOCKS_M:
        if length <= _capacity(version):
            return version
    raise ValueError("the link is %d characters long; the longest that fits is %d"
                     % (length, _capacity(max(BLOCKS_M))))


def _codewords(payload, version):
    """Text to the final byte sequence: header, padding, error correction, interleaving."""
    ec_count, block_sizes = BLOCKS_M[version]
    total_bits = sum(block_sizes) * 8

    bits = "0100" + format(len(payload), "0%db" % _length_bits(version))
    bits += "".join(format(byte, "08b") for byte in payload)
    bits += "0" * min(4, total_bits - len(bits))
    bits += "0" * (-len(bits) % 8)
    data = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
    pad = (0xEC, 0x11)
    data += [pad[i % 2] for i in range(sum(block_sizes) - len(data))]

    blocks, start = [], 0
    for size in block_sizes:
        blocks.append(data[start:start + size])
        start += size
    corrections = [_error_correction(block, ec_count) for block in blocks]

    out = []
    for i in range(max(block_sizes)):
        out += [block[i] for block in blocks if i < len(block)]
    for i in range(ec_count):
        out += [correction[i] for correction in corrections]
    return out


def _bch(value, polynomial, check_bits):
    """Value followed by its BCH check bits, used for the format and version areas."""
    remainder = value << check_bits
    top = polynomial.bit_length()
    while remainder.bit_length() >= top:
        remainder ^= polynomial << (remainder.bit_length() - top)
    return value << check_bits | remainder


def _draw_fixed_patterns(version):
    """The grid with everything that does not depend on the text.

    Returns (grid, fixed): grid[row][col] is 1 for dark, and fixed[row][col] is
    True where the text may not be written.
    """
    size = version * 4 + 17
    grid = [[0] * size for _ in range(size)]
    fixed = [[False] * size for _ in range(size)]

    def put(row, col, dark):
        grid[row][col] = int(dark)
        fixed[row][col] = True

    for i in range(size):                                   # timing lines
        put(6, i, i % 2 == 0)
        put(i, 6, i % 2 == 0)

    for row0, col0 in ((3, 3), (3, size - 4), (size - 4, 3)):   # three corner squares
        for dr in range(-4, 5):
            for dc in range(-4, 5):
                row, col = row0 + dr, col0 + dc
                if 0 <= row < size and 0 <= col < size:
                    put(row, col, max(abs(dr), abs(dc)) not in (2, 4))

    centres = ALIGNMENT[version]
    last = centres[-1] if centres else None
    for row0 in centres:                                    # small alignment squares
        for col0 in centres:
            if (row0, col0) in ((6, 6), (6, last), (last, 6)):
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    put(row0 + dr, col0 + dc, max(abs(dr), abs(dc)) != 1)

    for row, col in _format_cells(size):                    # filled in later, per mask
        put(row, col, False)
    put(size - 8, 8, True)                                  # always dark

    if version >= 7:
        value = _bch(version, 0x1F25, 12)
        for i in range(18):
            dark = value >> i & 1
            put(i // 3, size - 11 + i % 3, dark)
            put(size - 11 + i % 3, i // 3, dark)
    return grid, fixed


def _format_cells(size):
    """The 15 format cells, lowest bit first, for the first copy and then the second."""
    first = [(i, 8) for i in range(6)] + [(7, 8), (8, 8), (8, 7)]
    first += [(8, 14 - i) for i in range(9, 15)]
    second = [(8, size - 1 - i) for i in range(8)]
    second += [(size - 15 + i, 8) for i in range(8, 15)]
    return first + second


def _place_codewords(grid, fixed, codewords):
    """Writes the bytes in the standard zigzag, two columns at a time from the right."""
    size = len(grid)
    bits = [byte >> shift & 1 for byte in codewords for shift in range(7, -1, -1)]
    position = 0
    upward = True
    right = size - 1
    while right > 0:
        if right == 6:                                      # skip the timing column
            right -= 1
        for step in range(size):
            row = size - 1 - step if upward else step
            for col in (right, right - 1):
                if not fixed[row][col]:
                    grid[row][col] = bits[position] if position < len(bits) else 0
                    position += 1
        upward = not upward
        right -= 2


def _apply_mask(grid, fixed, mask):
    size = len(grid)
    out = [row[:] for row in grid]
    rule = MASKS[mask]
    for row in range(size):
        for col in range(size):
            if not fixed[row][col] and rule(row, col):
                out[row][col] ^= 1
    value = _bch(LEVEL_M_BITS << 3 | mask, 0x537, 10) ^ 0x5412
    for i, (row, col) in enumerate(_format_cells(size)):
        out[row][col] = value >> (i % 15) & 1
    return out


def _look_alike_pattern(n):
    """Dark-light-dark-light-dark in the ratio 1:1:3:1:1, n modules to one part, with a
    light run four times as wide on the left or on the right."""
    core = "1{%d}0{%d}1{%d}0{%d}1{%d}" % (n, n, 3 * n, n, n)
    return [re.compile("(?<=0{%d})(?=%s0{%d})" % (before, core, after))
            for before, after in ((4 * n, n), (n, 4 * n))]


LOOK_ALIKES = {n: _look_alike_pattern(n) for n in range(1, 9)}   # 8 parts of 7 fill version 10


def _corner_look_alikes(line):
    """How often a line looks like a corner square. Outside the code counts as light."""
    size = len(line)
    bordered = "0" * size + line + "0" * size
    found = 0
    for n in range(1, size // 7 + 1):
        if "1" * (3 * n) not in line:
            break
        for pattern in LOOK_ALIKES[n]:
            found += len(pattern.findall(bordered))
    return found


LONG_RUN = re.compile("0{5,}|1{5,}")


def _penalty(grid):
    """The standard's four scores for patterns that are hard to scan. Lower is better."""
    size = len(grid)
    lines = ["".join(map(str, row)) for row in grid]
    lines += map("".join, zip(*lines))                      # the columns
    score = 0
    for line in lines:
        for run in LONG_RUN.findall(line):                  # long runs of one colour
            score += len(run) - 2
        score += 40 * _corner_look_alikes(line)
    for upper, lower in zip(grid, grid[1:]):                # 2 by 2 blocks of one colour
        pairs = [a + b for a, b in zip(upper, lower)]       # 0 or 2 when both match
        score += 3 * sum(a == b != 1 for a, b in zip(pairs, pairs[1:]))
    dark = sum(map(sum, grid))                              # balance of dark and light
    total = size * size
    score += 10 * (abs(dark * 20 - total * 10) // total)
    return score


def encode(text, mask=None, version=None):
    """Text to a square grid of 0 and 1. `mask` and `version` are for testing."""
    payload = text.encode("utf-8")
    version = version or _smallest_version(len(payload))
    if len(payload) > _capacity(version):
        raise ValueError("the text does not fit in version %d" % version)
    grid, fixed = _draw_fixed_patterns(version)
    _place_codewords(grid, fixed, _codewords(payload, version))
    if mask is not None:
        return _apply_mask(grid, fixed, mask)
    return min((_apply_mask(grid, fixed, m) for m in range(8)), key=_penalty)


# --------------------------------------------------------------------------
# SVG
# --------------------------------------------------------------------------

def _outline(grid):
    """Traces the edge of every dark area, so touching modules become one shape.

    Printing many small squares side by side can leave hairline gaps between
    them. One outline cannot.
    """
    size = len(grid)

    def dark(row, col):
        return 0 <= row < size and 0 <= col < size and grid[row][col]

    # Edges run clockwise around dark modules: point -> list of directions out of it.
    edges = {}
    for row in range(size):
        for col in range(size):
            if not grid[row][col]:
                continue
            if not dark(row - 1, col):
                edges.setdefault((col, row), []).append((1, 0))
            if not dark(row, col + 1):
                edges.setdefault((col + 1, row), []).append((0, 1))
            if not dark(row + 1, col):
                edges.setdefault((col + 1, row + 1), []).append((-1, 0))
            if not dark(row, col - 1):
                edges.setdefault((col, row + 1), []).append((0, -1))

    commands = []
    for start in sorted(edges, key=lambda point: (point[1], point[0])):
        while edges[start]:
            point = start
            direction = edges[point].pop(0)
            steps = []
            while True:
                if steps and steps[-1][0] == direction:
                    steps[-1][1] += 1
                else:
                    steps.append([direction, 1])
                point = (point[0] + direction[0], point[1] + direction[1])
                if point == start:
                    break
                choices = edges[point]
                # Where two dark modules touch only at a corner, keep them separate.
                clockwise = (-direction[1], direction[0])
                direction = clockwise if clockwise in choices else choices[0]
                choices.remove(direction)
            path = "M%d %d" % (start[0] + QUIET_ZONE, start[1] + QUIET_ZONE)
            for (dx, dy), length in steps[:-1]:             # "z" draws the last side
                path += "h%d" % (dx * length) if dx else "v%d" % (dy * length)
            commands.append(path + "z")
    return "".join(commands)


def to_svg(grid, title):
    """A finished SVG: navy on white, white border included, sized for print."""
    side = len(grid) + 2 * QUIET_ZONE
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="{inches}in" height="{inches}in" '
        'viewBox="0 0 {side} {side}" shape-rendering="crispEdges">\n'
        "<title>{title}</title>\n"
        '<path fill="{white}" d="M0 0h{side}v{side}h-{side}z"/>\n'
        '<path fill="{navy}" fill-rule="evenodd" d="{path}"/>\n'
        "</svg>\n"
    ).format(inches=PRINT_INCHES, side=side, white=WHITE, navy=NAVY,
             title=title.replace("&", "&amp;").replace("<", "&lt;"), path=_outline(grid))


# --------------------------------------------------------------------------
# Checking what was typed
# --------------------------------------------------------------------------

def check_base_link(link):
    """Returns the link ready for a code to be added, or raises Problem."""
    link = link.strip()
    if not re.match(r"[!-~]+\Z", link):
        raise Problem("The link has a space or an unusual character in it. Copy it again from the "
                      "address bar: %r" % link)
    try:
        parts = urlsplit(link)
        host = parts.hostname
        parts.port
    except ValueError:
        raise Problem("This is not a complete web address: %s\nIt should look like "
                      "https://example.com/gift/" % link)
    if parts.scheme.lower() != "https":
        raise Problem("The link must start with https:// . This one does not: %s" % link)
    if not host or not re.match(r"[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\Z", host) or "." not in host:
        raise Problem("This is not a complete web address: %s\nIt should look like "
                      "https://example.com/gift/" % link)
    if "@" in parts.netloc:
        raise Problem("The link must not hold a user name or password.")
    if "#" in link:
        raise Problem("Leave off the # and everything after it. The code would be lost.")
    if any(name == "c" for name, _ in parse_qsl(parts.query, keep_blank_values=True)):
        raise Problem("The link already has a code in it (c=). Leave that part off.")
    if re.search(r"[\"<>\\^`{|}]", link):
        raise Problem("The link has a character that web addresses do not allow: %s" % link)

    base, _, query = link.partition("?")
    if not parts.path:
        base += "/"
    elif not base.endswith("/") and "." not in base.rsplit("/", 1)[1]:
        print("Note: the link does not end in /. If the page is a folder, add the / so\n"
              "      phones are not sent through an extra step: %s/\n" % base)
    query = query.strip("&")
    return base + "?" + (query + "&" if query else "") + "c="


def check_code(code):
    """Returns what is wrong with a code, or None."""
    if len(code) > MAX_CODE_LENGTH:
        return "is longer than %d characters" % MAX_CODE_LENGTH
    if not re.match(r"[A-Za-z0-9-]+\Z", code):
        return "may only have letters, digits and hyphens"
    if not CODE_PATTERN.match(code):
        return "may not start or end with a hyphen"
    return None


def read_codes(path):
    """Reads one code per line. Returns (codes, duplicates) or raises Problem."""
    try:
        with open(path, encoding="utf-8-sig") as handle:
            lines = handle.read().splitlines()
    except OSError as error:
        raise Problem("Could not open %s: %s.\nCheck the spelling, and that the window is in the folder "
                      "with the file. It is now in:\n  %s" % (path, error.strerror, os.getcwd()))
    except UnicodeDecodeError:
        raise Problem("%s is not a plain text file. Save it as plain text (UTF-8), "
                      "one code per line." % path)

    first_line, by_lower, duplicates, problems = {}, {}, {}, []
    for number, line in enumerate(lines, 1):
        code = line.strip()
        if not code or code.startswith("#"):
            continue
        wrong = check_code(code)
        if wrong:
            problems.append("line %d: %r %s" % (number, code, wrong))
        elif code in first_line:
            duplicates.setdefault(code, [first_line[code]]).append(number)
        elif code.lower() in by_lower:
            twin = by_lower[code.lower()]
            problems.append("line %d: %s differs from %s on line %d only in capital letters"
                            % (number, code, twin, first_line[twin]))
        else:
            first_line[code] = number
            by_lower[code.lower()] = code
    if problems:
        shown = problems[:20]
        if len(problems) > len(shown):
            shown.append("and %d more" % (len(problems) - len(shown)))
        raise Problem("Nothing was made. Please fix these codes in %s:\n  %s"
                      % (path, "\n  ".join(shown)))
    if not first_line:
        raise Problem("There are no codes in %s. Put one on each line." % path)
    return list(first_line), duplicates


# --------------------------------------------------------------------------
# Running it
# --------------------------------------------------------------------------

def write_svg(path, prefix, code):
    """Writes one file. Returns True if it replaced a different QR code."""
    link = prefix + code
    try:
        svg = to_svg(encode(link), link)
    except ValueError as error:
        raise Problem("Nothing was made for %s: %s." % (code, error))
    replaced = False
    if os.path.exists(path):
        with open(path, "rb") as handle:
            replaced = handle.read() != svg.encode("utf-8")
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(svg)
    return replaced


def main():
    parser = Parser(
        "python3 make-qr.py https://example.com/gift/ codes.txt",
        description="Makes one print-quality QR code (SVG) for each gift code.")
    parser.add_argument("link", help="the page's address, for example https://example.com/gift/")
    parser.add_argument("codes", nargs="?", help="a text file with one gift code per line")
    parser.add_argument("--out", metavar="FOLDER", default=os.path.join(HERE, "out"),
                        help="where to put the files (default: out/ beside this script)")
    parser.add_argument("--one", metavar="CODE", help="make a single code instead of a list")
    parser.add_argument("--file", metavar="PATH", help="with --one: the file to write")
    options = parser.parse_args()

    if bool(options.codes) == bool(options.one):
        parser.error("give a text file of codes, or --one CODE")
    if options.file and not options.one:
        parser.error("--file only works together with --one")

    prefix = check_base_link(options.link)
    duplicates = {}
    if options.one:
        wrong = check_code(options.one)
        if wrong:
            raise Problem("The code %r %s." % (options.one, wrong))
        codes = [options.one]
    else:
        codes, duplicates = read_codes(options.codes)
    longest = max(codes, key=len)
    try:
        _smallest_version(len(prefix + longest))
    except ValueError as error:
        raise Problem("Nothing was made: with the code %s, %s. Use a shorter address."
                      % (longest, error))

    if options.file:
        write_svg(options.file, prefix, options.one)
        print("Made %s\nIt opens %s" % (options.file, prefix + options.one))
        return

    names = {code: "qr-%s.svg" % code for code in codes}
    os.makedirs(options.out, exist_ok=True)
    older = set(name for name in os.listdir(options.out) if name.lower().endswith(".svg"))
    older -= set(names.values())
    replaced = 0
    for done, code in enumerate(codes, 1):
        replaced += write_svg(os.path.join(options.out, names[code]), prefix, code)
        if done % 1000 == 0 and done < len(codes):
            print("%d of %d" % (done, len(codes)), flush=True)

    print("Made %d QR code%s in %s" % (len(codes), "" if len(codes) == 1 else "s", options.out))
    print("The first one opens %s" % (prefix + codes[0]))
    if duplicates:
        print("\nCheck your list. These codes are in it more than once. Each was made once:")
        for code, numbers in duplicates.items():
            print("  %s on lines %s" % (code, ", ".join(map(str, numbers))))
    if replaced:
        print("\n%d of these took the place of a file with the same name that opened a different\n"
              "address. To keep both sets, use another folder: --out out-b" % replaced)
    if older:
        print("\nThe folder also holds %d SVG file%s from an earlier run. Remove %s before you\n"
              "send the folder to the printer, unless you want %s."
              % (len(older), "" if len(older) == 1 else "s",
                 "it" if len(older) == 1 else "them", "it" if len(older) == 1 else "them"))


if __name__ == "__main__":
    run(main)
