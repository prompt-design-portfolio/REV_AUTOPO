#!/usr/bin/env python3
"""How many homes each group needs before a difference between groups can be trusted.

    python3 power.py --no-contact 0.3 --card-only 1.5 --card-email 1.86

The numbers are the response rates you expect, in percent.
See README.md. Needs Python 3.8 or newer and nothing else.
"""

import argparse
import itertools
import math
import os
import sys
from statistics import NormalDist

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "shared"))
from tool_kit import CARD_EMAIL, CARD_ONLY, NO_CONTACT, Parser, Problem, run  # noqa: E402


def homes_needed(one, two, power=0.80, confidence=0.95, exact=False):
    """Homes per group to tell two rates apart, for a two-sided test with equal groups.

    The usual formula for comparing two shares, the same as power.prop.test in R.
    """
    spread = NormalDist().inv_cdf(1 - (1 - confidence) / 2)
    reach = NormalDist().inv_cdf(power)
    middle = (one + two) / 2
    top = (spread * math.sqrt(2 * middle * (1 - middle))
           + reach * math.sqrt(one * (1 - one) + two * (1 - two)))
    number = (top / (one - two)) ** 2
    return number if exact else math.ceil(number)


def percent(text):
    try:
        number = float(text.strip().rstrip("%"))
    except ValueError:
        number = -1
    if not 0 < number < 100:
        raise argparse.ArgumentTypeError("%s is not a percentage above 0 and below 100" % text)
    return number


def main():
    parser = Parser(
        "python3 power.py --no-contact 0.3 --card-only 1.5 --card-email 1.86",
        description="How many homes each group needs. Rates are in percent: 1.5 means 1.5%%.")
    parser.add_argument("--no-contact", type=percent, metavar="RATE", help="expected rate with no contact")
    parser.add_argument("--card-only", type=percent, metavar="RATE", help="expected rate with a card")
    parser.add_argument("--card-email", type=percent, metavar="RATE",
                        help="expected rate with a card and an email")
    parser.add_argument("--power", type=percent, default=80, metavar="PERCENT",
                        help="the chance of seeing a difference that is real (default: 80)")
    parser.add_argument("--confidence", type=percent, default=95, metavar="PERCENT",
                        help="how sure to be that a difference is not luck (default: 95)")
    options = parser.parse_args()

    rates = [(name, rate) for name, rate in ((NO_CONTACT, options.no_contact), (CARD_ONLY, options.card_only),
                                             (CARD_EMAIL, options.card_email)) if rate is not None]
    if len(rates) < 2:
        raise Problem("Give the expected rate of at least two groups, for example:\n"
                      "  --no-contact 0.3 --card-only 1.5")
    pairs = list(itertools.combinations(rates, 2))
    for (one, rate_one), (two, rate_two) in pairs:
        if rate_one == rate_two:
            raise Problem("The rates for %s and %s are the same (%g%%), so there is no difference to find.\n"
                          "Change one of them."
                          % (one, two, rate_one))

    print("Homes needed in EACH group, at %g%% power and %g%% confidence (two-sided):\n"
          % (options.power, options.confidence))
    most = 0
    for (one, rate_one), (two, rate_two) in pairs:
        need = homes_needed(rate_one / 100, rate_two / 100, options.power / 100, options.confidence / 100)
        most = max(most, need)
        print("  %-52s %9s" % ("%s %g%% against %s %g%%" % (one, rate_one, two, rate_two),
                               "{:,}".format(need)))
    if len(pairs) > 1:
        print("\nTo answer all of these, each group needs {:,} homes, {:,} in total.".format(
            most, most * len(rates)))
    print("\nThis is only as good as the rates you typed. If the real difference is smaller,\n"
          "you need more homes. Appointments and sales are rarer than leads, so telling\n"
          "groups apart on those takes more homes too.")
    small = [rate for _, rate in rates if rate < 0.05]
    if small:
        print("\nCheck: %g was read as %g%%, a very low rate. If you meant %g%%, type %g."
              % (max(small), max(small), round(max(small) * 100, 6), round(max(small) * 100, 6)))


if __name__ == "__main__":
    run(main)
