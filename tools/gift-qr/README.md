# QR codes for the gift postcard

There are two tools here:

- `make-cards.py` starts from **a list of homes**. It gives every home its own secret code, and
  makes the QR code and the links. Use this for the pilot.
- `make-qr.py` starts from **a list of codes you already have**, or makes one code on its own.

**Before you print, use the final web address.** A printed QR code cannot be
changed. If the page moves later, every card already mailed stops working.

First time? Read "Set up once" in the README one folder up.

## Cards for a list of homes

1. Use `assignment.csv`, the file the `split` tool made. Any CSV file with the columns **Address**
   and **Zip** (or **City**) works too.
2. Open Terminal or Command Prompt in this folder. Try the made-up homes first:

   ```
   python3 make-cards.py https://example.com/ sample/sample-assignment.csv --drop drop1
   ```

   On Windows, type `py` in place of `python3`.
3. Look in the new folder `out-cards`:
   - `cards.csv` is your list with four new columns: **Code**, **QR file**, **Card link** and
     **Email link**.
   - `qr` holds one QR code for each home.
4. **Scan a few with a phone** and check that the right page opens. Scan the printer's proof too.
5. Done practicing? Delete `out-cards` before you make the real cards.

| Add | What it does |
| --- | --- |
| `--drop drop1` | Puts the name of the mailing in every link |
| `--version b` | Opens version B of the page. Leave it out for the normal page |
| `--out out-drop2` | Uses another folder. Do this for every new drop or version |
| `--book FILE` | Uses a code book from another place |

**Keep the code book.** The tool saves `code-book.csv` beside your list of homes. It says which
code belongs to which home. With it, a home gets the same code every time. Without it, new codes
are made that do not match the printed cards. The `matchback` tool needs it too. Copy it to a
safe, private place, and use the same one for every drop.

**Who gets what.** If your file has a **Group** column, homes in `no contact` and `not in pilot`
get no code and no card. Homes in `card only` get no email link. Two rows for the same home make
one card.

**About the codes.** They are random, never repeat in a code book, and have nothing to do with the
address. Letters and digits
that look alike are left out, such as 0 and O.

## QR codes for a list of codes

What you need: a plain text file with one gift code on each line, saved in this folder as
`codes.txt`:

```
K7M2QX
P4T9BD
H8W3RN
```

A code can have letters, digits and hyphens, up to 40 characters. Use codes that
mean nothing on their own. The code shows in the web address when a phone opens it,
so never put a name, street or phone number in one.

### Make them

1. Open Terminal on a Mac, or Command Prompt on Windows, in this folder.
2. Type this, with your own web address:

   ```
   python3 make-qr.py https://example.com/gift/ codes.txt
   ```

   On Windows, type `py` in place of `python3`.
3. Look in the new `out` folder. The code `K7M2QX` becomes `qr-K7M2QX.svg`.
4. **Scan a few with a phone** and check that the right page opens. Scan the
   printer's proof too.

For cards that use version B of the wording, end the address with `?v=b`, put quotation
marks around it, and send them to their own folder so the two sets cannot mix:

```
python3 make-qr.py "https://example.com/gift/?v=b" codes-b.txt --out out-b
```

Give each card its own code. Do not use the same code on an A card and a B card.

### What it checks for you

| What it finds | What it does |
| --- | --- |
| A space or symbol in a code | Lists each one with its line number and makes nothing |
| Two codes that differ only in capital letters | The same. The two files would overwrite each other |
| The same code twice | Makes it once and tells you which lines to look at |
| An address that does not start with `https://` | Stops |
| Files left in the folder from an earlier run | Makes the new ones and tells you about the old ones |

## Notes for the printer

- Keep the white border. Phones need it to find the code.
- Print it 1 inch wide or larger, border included.
- Keep it dark on white, with nothing on top of it.

## Keep your list private

This repository is public. The finished QR codes and any text file whose name starts
with `codes` are left out when you use git on your computer, and so are CSV files. **GitHub's upload page does
not check that.** Never upload a list of codes, or a list of which code belongs to
which home, to this repository.

## One code on its own

```
python3 make-qr.py https://example.com/gift/ --one TEST --file qr-test.svg
```
