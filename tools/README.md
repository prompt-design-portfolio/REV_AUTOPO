# Tools for the postcard pilot

Five small tools. Each one reads and writes CSV files, which Excel can open and save.

| Step | Folder | What it does |
| --- | --- | --- |
| 1 | `power` | Says how many homes each group needs |
| 2 | `score` | Ranks homes from three facts about the house |
| 3 | `split` | Puts homes at random into card only, card plus email, or no contact |
| 4 | `gift-qr` | Gives each home a secret code, a QR code and its links |
| 5 | `matchback` | After 90 days, compares the groups |

Start with the README in each folder. Every tool has made-up sample files to practice on,
except `power`, which needs none.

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

## Keep lists private

This repository is public. Lists of homes, codes, leads and sales stay on your own computer.
**Never upload one to GitHub.** The upload page there does not check for you.

## For the person who looks after the code

Run the tests in each folder, `shared` included, with `python3 -m unittest`.
Do not change how `shared/tool_kit.py` reads addresses during a pilot. Every tool has to read
an address the same way from the first mailing to the last results.
