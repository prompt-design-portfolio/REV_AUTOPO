# See what the pilot did

After 90 days, this matches your leads, appointments and sales to the homes in the pilot, and
compares the three groups.

**Every home counts in the group it was assigned to, whether or not it scanned.** That is what
makes the comparison fair. A no-contact home that calls counts for no contact.

First time? Read "Set up once" in the README one folder up.

## What you need

| File | Columns it needs |
| --- | --- |
| The assignment file, from the `split` tool | Leave it as it is |
| The code book, `code-book.csv`, from the `gift-qr` tool | Leave it as it is |
| Leads | **Code** or **Address** with **Zip** (or **City**), and **Date** |
| Appointments | The same, and **Status** |
| Sales | The same. **Status** if cancelled sales are in the file |
| Scans, if step counts are turned on | **code**, **time**, and **ch** if there is one |

Leave out a file you do not have. One of leads, appointments or sales is enough.
If the leads file has a column **Answer** with the answer to the opening question, you also get
results for each answer. If that column has another name, add `--answer-column "Its name"`.

## Use it

Open Terminal or Command Prompt in this folder. Try the made-up files first. Type it all on
one line:

```
python3 matchback.py --assignment sample/sample-assignment.csv --codes sample/sample-codes.csv --leads sample/sample-leads.csv --appointments sample/sample-appointments.csv --sales sample/sample-sales.csv --scans sample/sample-scans.csv --mailed 2026-08-03 --cost-card-only 900 --cost-card-email 1000
```

On Windows, type `py` in place of `python3`. The sample numbers are invented. They say nothing
about what a real mailing will do.

| Part | What to type |
| --- | --- |
| `--mailed` | The day the cards went out. Rows before that day do not count. Always use it |
| `--days` | How many days after that count. 90 unless you change it |
| `--cost-card-only` | Everything that group cost: print, postage, list |
| `--cost-card-email` | The same for card plus email |

The results are in the `out` folder:

- `report.txt`: the report to read
- `results.csv`: the same numbers for Excel
- `homes.csv`: each home, its group and what it did
- `rows-to-check.csv`: every row that matched no home or looks odd, with the reason

## How to read it

- **Range.** The real rate is likely to be inside it. This is the 95% confidence interval.
- **Points.** 1.5% against 0.3% is +1.2 points. This is the lift.
- **"The range includes zero, so this could be luck."** You cannot say that the card made a
  difference. You also cannot say that it did not.
- **"Too few to rely on."** Fewer than 10 homes in the two groups together. Wait for more.
- **Cost per lead** counts every home in the group that responded, also the ones that would
  have called without a card.

## How it matches

1. By the code first. If there is none, or it is not known, by the address.
2. A home counts once, even if someone scans, calls and calls again.
3. If the code and the address belong to two different homes, the code decides. The row is in
   `rows-to-check.csv`.
4. A lead from a link a neighbor shared (`ch=ref`) does not count for the home that shared it.
   It counts only if its own address is in the pilot.
5. An address needs a ZIP code or a city. Many towns have the same street names.
6. No row disappears. "Where every row went" in the report adds up to every row in your files.

## If it stops at a status

Every company uses its own words. If the tool does not know one, it stops and lists it. Then
type all the words that mean the appointment was kept, or the sale stands:

```
--kept "Sat,Demo no sale" --sold "Sold,Installed"
```

Every other word then counts as not kept, or not sold.
