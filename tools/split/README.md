# Split the homes into groups

This puts homes at random into three groups: **card only**, **card plus email** and **no
contact**. You choose how many homes go in each. The groups come out balanced: each county and
score tier is spread evenly over them.

The file it writes is the **assignment file**. All results are matched against it later, so keep
it safe.

First time? Read "Set up once" in the README one folder up.

## Use it

1. Use the file the `score` tool made. Your file needs the columns **Address**, **Zip** (or
   **City**), **County** and **Score tier**.
2. Open Terminal or Command Prompt in this folder. Try the made-up homes first:

   ```
   python3 split.py sample/sample-scored.csv --card-only 75 --card-email 75 --no-contact 75
   ```

   On Windows, type `py` in place of `python3`.
3. Look at the table it prints. The numbers in each line should be close to each other.
4. Find `assignment.csv` in the `out` folder. It is your file with a **Group** column added.
   `assignment-record.txt` beside it says how the split was made. **Copy both to a safe,
   private place.**

Not sure how many homes you need? Use the `power` tool.

## Good to know

- **Split once, before anything is mailed.** Do not try several seeds and pick the one you like.
  That is no longer random.
- The same homes with the same seed give the same answer, in any row order. The seed is `2026`
  unless you add your own, like `--seed 7`. A changed list gives a changed split.
- The tool will not replace an assignment file with a different one. Done practicing? Delete the
  `out` folder before you make the real split.
- Two rows for the same address always go in the same group and count as one home. `12 North
  Example Street #3` and `12 N. Example St Apt 3` are the same address.
- If there are more homes than places, the rest are marked `not in pilot`. They are picked at
  random too. Do not mail them.
- **One home with two ZIP codes**, or a ZIP on one row and none on the other, counts as two homes. The
  tool lists such rows. Fix them and split again before you mail.
- **Homes without an email.** If some homes in card plus email have no email address, the tool
  counts them. For a fair test of the email, split only homes that have one.
