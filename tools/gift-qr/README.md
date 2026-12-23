# QR codes for the gift postcard

This makes one QR code for each gift code on your list. Each QR code is its own
SVG file: navy on white, sharp at any size, ready for the printer.

**Before you print, use the final web address.** A printed QR code cannot be
changed. If the page moves later, every card already mailed stops working.

## What you need

- A computer with Python 3.8 or newer (free, from python.org). Nothing else to install.
- This folder on your computer. On GitHub, open the repository's first page and
  choose **Code**, then **Download ZIP**. Unzip it and open `tools`, then `gift-qr`.
- A plain text file with one gift code on each line, saved in this folder as `codes.txt`:

```
K7M2QX
P4T9BD
H8W3RN
```

A code can have letters, digits and hyphens, up to 40 characters. Use codes that
mean nothing on their own. The code shows in the web address when a phone opens it,
so never put a name, street or phone number in one.

## Make the QR codes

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

## What it checks for you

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
with `codes` are left out when you use git on your computer. **GitHub's upload page does
not check that.** Never upload a list of codes, or a list of which code belongs to
which home, to this repository.

## One code on its own

```
python3 make-qr.py https://example.com/gift/ --one TEST --file qr-test.svg
```
