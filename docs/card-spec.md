# What the postcard needs

For whoever designs and prints the card. The card has one job: get the homeowner to scan it. The page does the rest.

## Must be on the card

| What | Exact words or rule |
| --- | --- |
| Headline | `Improving your home this year?` and `This one's on us.` |
| What to do | `Open your gift`, right beside the QR code |
| QR code | A different one for each home, from `tools/gift-qr`. At least 1 inch wide with its white border. Dark on white, with nothing on top of it |
| Gift code in letters | Under the QR code, for people who type the address. Print the same code that is in that home's QR |
| Web address in letters | A short Thompson Creek address that opens the page. People who use it can type in their gift code there |
| Phone number | One number used for this mailing only, so that calls from the card can be counted |
| Offer | `Half price per window`. If the amounts are on the card too: `Regular price $2,800. Your price $1,400 a window.` |
| Which window | `Price for our 7900 double-hung window.` |
| Terms | `Installation included. Minimum of four windows. Good for 30 days after you claim it.` |
| License | `MHIC # 125294`, and the number for each other state you mail to |
| Who it is from | The logo, and the company's postal address |

**The card and the page must say the same.** The page takes its words from `js/config.js` and `js/copy.js`. If the offer, the terms or
the license line changes in one place, change it in the other before anything is printed.

## Proof

Use the lines that are on the page, and only once they are approved there: `Over 71,000+ 5-Star Reviews`, `Family owned since 1980`,
`Made in our own factory`, `Our own installers`. Choose one or two. `docs/content-sources.md` says where each one comes from.

## Leave off

- A last day. The offer runs for 30 days from the moment somebody claims it.
- The monthly price. It needs its conditions beside it, and there is no room for them on a card.
- Anything about energy savings, tax credits, or how few are left.
- The homeowner's own name, permit or purchase date beside the offer. The address block is enough.
- A promise to call within 10 minutes. The page makes it only while somebody is there to call.

## Before you print

1. **Use the final web address.** A printed QR code cannot be changed. The address on GitHub is for trying things out.
2. Name the mailing, for example `drop1`, and use that name when you make the codes. All counts are kept by that name.
3. For two versions of the card, read "Measuring, and comparing two versions" in the page's README first.
4. Make sure the page is live, not a preview, and that a request from a test card (`TEST`) arrives.
5. Scan five printed proofs with an iPhone and an Android phone, in evening light, at arm's length. Type in the short address once too.
6. Compare the gift code in letters with the one in the QR on each of those five.
7. Ask the mail house to confirm the card size, the space for the address, and the postage. If you use Informed Delivery, the picture
   and its rules are in `email/README.md`.

## Keep private

The list of homes and codes never goes into this repository. It is public.
