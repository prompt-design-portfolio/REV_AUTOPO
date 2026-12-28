# Score the homes

This ranks homes by how likely they are to want windows. It looks at three facts about the
house: **year built, last sale date and permit type**.

**It never uses anything else.** Not the neighborhood, ZIP, income, assessed value, name or
anything about a person. If your file has such columns, the tool lists them and says that
it did not use them.

**The score never changes the offer.** Every home gets the same one: half price per
window, good for 30 days after somebody asks for it.

First time? Read "Set up once" in the README one folder up.

## Use it

1. Save your list of homes as a CSV file in this folder. It needs these columns:

   | Column | Example |
   | --- | --- |
   | Address | `1 Example Lane` |
   | Zip, or City | `00001` |
   | Year Built | `1978`, or empty |
   | Last Sale Date | `3/4/2019` or `2019-03-04`, or empty |
   | Permit Type | `Roof replacement`, or empty |

   Other columns are fine and stay in the file. The next tool also needs a **County** column.
2. Open Terminal or Command Prompt in this folder. Try the made-up homes first:

   ```
   python3 score.py sample/sample-homes.csv
   ```

   On Windows, type `py` in place of `python3`.
3. Open `out/scored.csv`. It has three new columns: **Rank**, **Score** (0 to 100) and
   **Score tier** (A is the highest).

## Good to know

- Homes with the same score get the same rank and tier, so tiers are not all the same size.
- Homes with equal scores are listed in a scrambled order that is always the same. That way
  the order of your list, by ZIP for example, cannot decide who comes first.
- A home with several rows, one for each permit for example, gets its highest score on all of them.
- The years since a sale are counted up to today. To get the same scores another day, add the
  first day: `--as-of 2027-01-15`.

## The weights are a starting guess

Nobody has measured them yet. They are in `score-settings.ini`, with notes. Open it with
Notepad or TextEdit, change the numbers after the `=` signs, and save. After the pilot, change
them to fit who really responded. The tool refuses settings for any fact beyond the three.
