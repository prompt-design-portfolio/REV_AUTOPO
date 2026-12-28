# How many homes do we need?

Type the response rates you expect, in percent. The tool says how many homes each group needs
before a difference between the groups can be told apart from luck.

First time? Read "Set up once" in the README one folder up.

## Use it

Open Terminal or Command Prompt in this folder and type:

```
python3 power.py --no-contact 0.3 --card-only 1.5 --card-email 1.86
```

On Windows, type `py` in place of `python3`. Type `1.5` for 1.5%, not `0.015`.
Those three rates are examples, not a forecast. Use your own. You can leave one out.

It answers:

```
  no contact 0.3% against card only 1.5%                     972
  no contact 0.3% against card plus email 1.86%              688
  card only 1.5% against card plus email 1.86%            20,006
```

The numbers behind the plan, checked with a second method:

| Comparison | Homes in each group |
| --- | --- |
| 0.3% against 1.5%: does a card work at all? | 972, so about 970 |
| 1.5% against 1.86%: does an email add a little? | 20,006, so about 20,000 |
| 1.5% against 2.0%: does an email add half a point? | 10,795, so about 10,800 |

Each number is for **each** group. So 972 means 972 homes with a card and 972 without.

## What this means

- A big difference shows up with few homes. A small one needs many.
- With about 1,000 homes in each group you can learn whether a card works at all. You cannot
  learn whether adding an email helps a little.
- Appointments and sales are rarer than leads, so they need more homes.

## Settings

| Add | To change |
| --- | --- |
| `--power 90` | The chance of seeing a difference that is really there. Normally 80 |
| `--confidence 99` | How sure to be that a difference is not luck. Normally 95 |

The test is two-sided: it would also notice if a card made things worse.
