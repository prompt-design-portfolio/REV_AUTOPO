# Tools for the postcard pilot

Five small tools. Each one reads and writes CSV files, which Excel can open and save.

| Step | Folder | What it does |
| --- | --- | --- |
| 1 | `power` | Says how many homes each group needs |
| 2 | `score` | Ranks homes from three facts about the house |
| 3 | `split` | Puts homes at random into card only, card plus email, or no contact |
| 4 | `gift-qr` | Gives each home a secret code, a QR code and its links |
| 5 | `matchback` | After 90 days, compares the groups |

**The offer is the same for every home:** half price per window, good for 30 days after somebody asks
for it. No tool changes it, and no date is printed on the card.

The README in each folder says more. Every tool has made-up sample files to practice on,
except `power`, which needs none.

## From a list of homes to a result

Try the whole way with made-up homes first. Do "Set up once" below, open the window in this
`tools` folder, and type each command on one line. On Windows, type `py` in place of `python3`.

**1. How many homes?** Type the response rates you expect, in percent.

```
python3 power/power.py --no-contact 0.3 --card-only 1.5
```

It says 972 homes in each group. The practice list has only 240, so its results mean nothing.

**2. Rank the homes.**

```
python3 score/score.py score/sample/sample-homes.csv --as-of 2026-07-01
```

`--as-of` keeps the practice the same on any day. Leave it out for your own list.

**3. Split them by chance.** Do this once, before anything is mailed.

```
python3 split/split.py score/out/scored.csv --card-only 75 --card-email 75 --no-contact 75
```

**4. Make a code, a QR picture and a link for each home that gets a card.** Use the page's final
address in place of `https://example.com/`.

```
python3 gift-qr/make-cards.py https://example.com/ split/out/assignment.csv --drop spring1
```

`gift-qr/out-cards` now holds what the printer needs. Scan a few with a phone. **Copy
`split/out/assignment.csv` and `split/out/code-book.csv` to a safe, private place.** Without
them there is no result.

**5. After 90 days, compare the groups.** Nobody has mailed the practice cards, so this uses made-up
leads, and the made-up code book that goes with them.

```
python3 matchback/matchback.py --assignment split/out/assignment.csv --codes matchback/sample/sample-codes.csv --leads matchback/sample/sample-gift-page-leads.csv matchback/sample/sample-office-leads.csv --appointments matchback/sample/sample-appointments.csv --sales matchback/sample/sample-sales.csv --scans matchback/sample/sample-gift-page-steps.csv --mailed 2026-08-03
```

Read `matchback/out/report.txt`. In the practice, 14 of 75 card only homes responded, 19 of 75 with
an email too, and 4 of 75 with no contact. For the real result use your own `code-book.csv`, the sheets
`Leads` and `Steps` from the gift page's Google Sheet, **and every lead the office got, with its
address**. The README in `matchback` says why.

**Done practicing?** Delete `score/out`, `split/out`, `gift-qr/out-cards` and `matchback/out` before you
start with real homes.

## Set up once

1. Install Python 3.8 or newer, free from python.org. On Windows, tick **Add Python to PATH**.
2. On GitHub, open the repository's first page and choose **Code**, then **Download ZIP**.
   Unzip it. **Keep the whole `tools` folder together.** The tools share the folder `shared`.
3. Open a window to type in:
   - **Mac:** open Terminal. Type `cd` and a space, drag the tool's folder onto the window
     and press Return.
   - **Windows:** open the tool's folder, click the address bar at the top, type `cmd` and
     press Enter.

The READMEs say `python3`. On Windows, type `py` in place of `python3`.
Put quotation marks around a file name that has spaces in it.

## Save a file from Excel

Choose **File**, **Save As**, then **CSV UTF-8 (Comma delimited)**. The first row must hold the
column names. When a file has a mistake, the tool tells you the row and makes nothing. Row
numbers are the ones Excel shows.

From the Google Sheet: open the sheet called `Leads` or `Steps`, then choose **File**, **Download**,
**Comma Separated Values**. It saves only the sheet that is open.

Dates are read month first: `3/4/2027` is March 4.

## Keep lists private

This repository is public. Lists of homes, codes, leads and sales stay on your own computer.
**Never upload one to GitHub.** The upload page there does not check for you.

## For the person who looks after the code

Run the tests in each folder, `shared` included, with `python3 -m unittest`. One of them runs the
walkthrough above, word for word. Type `git config core.hooksPath .githooks` once in your copy: git then
looks for customer data before every commit. That check needs Node.
Do not change how `shared/tool_kit.py` reads addresses during a pilot. Every tool has to read
an address the same way from the first mailing to the last results.
