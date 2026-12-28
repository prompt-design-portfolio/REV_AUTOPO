# Where the facts on the gift page come from

One row for each fact about the company that the page can show. Everything marked "To be confirmed" shows only in preview until Thompson Creek approves it.

**Read this first.** The website lines below were read on December 27, 2026 and handed over with the build plan. They have not been compared with the site again: thompsoncreek.com refused the automated visits. Before a line is approved, someone has to open its page and compare the words.

| On the page | Words in the settings | Website wording, or other source | Page | Status |
| --- | --- | --- | --- | --- |
| Beside each button | Over 71,000+ 5-Star Reviews | "Over 71,000+ 5-Star Reviews". No review site or average is named, so the page shows none | [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Beside each button | Family owned since 1980 | "We're family owned and proudly local" and "Trusted by Mid-Atlantic homeowners since 1980", joined into one line | [About us](https://www.thompsoncreek.com/about-us/), [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Beside each button | Made in our own factory | "Maryland-manufactured replacement windows & doors, installed by our own experts" | [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Beside each button | Our own installers | The same sentence | [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Offer card, form | Minimum of four windows. | Given by Corey on December 28, 2026 | Corey | Confirmed |
| Window tag, offer card, form | Regular price $2,800, gift price $1,400 a window, for our 7900 double-hung window | Given by Corey on December 28, 2026 | Corey | Confirmed |
| Offer card, small tags, form | or $15.90 a month. 15 years at 10.99% APR. No prepayment penalty. 180 payments, nothing down, with approved credit. Four windows are $63.61 a month. | 15 years, 10.99 interest and no prepayment penalties: Corey, December 28, 2026. The payments are worked out from that. **To confirm: that 10.99 is the APR, that nothing is paid down, and "with approved credit"** | Corey | To be confirmed |
| Offer card | Do it once. Covered for 50 years. | "50-year No-Hassle Warranty on both the product and the installation". Shown only together with the line that says for which window | [Double-hung windows](https://www.thompsoncreek.com/windows/double-hung-windows/), Warranty Quick Reference | To be confirmed |
| Offer card | 50-year coverage is for our 7900 double-hung window. Color coating, 15 years. | Warranty Quick Reference (`js/warranty.js`) | Company document | To be confirmed |
| Warranty page, top | The plain summary | Warranty Quick Reference (`js/warranty.js`). The terms under it keep their exact words | Company document | To be confirmed |
| First screen, form | MHIC # 125294 | "MHIC # 125294" | [Home](https://www.thompsoncreek.com/) | To be confirmed. Other states mailed need their own numbers |
| Form | 4200 Parliament Place, Suite 600, Lanham, MD 20706 | The same | [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Form | (301) 450-6862 | The same. Use it only until there is a tracked number for this mailing | [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Form | Link to the privacy policy | The page itself | [Privacy policy](https://www.thompsoncreek.com/privacy-policy-for-thompson-creek-window-company/) | To be confirmed |
| Form | No obligation | "free, no-obligation price estimate" | [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Form, thank-you screen | We call you to set a time that suits you. We visit, measure your windows and answer your questions. You get your price in writing, with no obligation. | The no-obligation estimate is on the home page. **The order of the steps and "in writing" need a yes from the sales team** | [Home](https://www.thompsoncreek.com/) | To be confirmed |
| Form | No payment requested | True of this form, which has no payment field | The page itself | To be confirmed |
| Keys | In most cases, our own crew can replace every double-hung window in one day. | "In most cases, our factory-trained crews can replace every double hung window in one day" | [Double-hung windows](https://www.thompsoncreek.com/windows/double-hung-windows/) | To be confirmed |
| Keys | Made to order in our own factory | Made to order at the Upper Marlboro, MD factory | [Custom windows](https://www.thompsoncreek.com/windows/custom-windows/) | To be confirmed |
| Keys, for "Just looking" | Cozier in winter, cooler in summer, and less energy to get there. | **No source page found yet for this wording.** General benefits of a new window, with no figure. Marketing should confirm it or give a line of their own | None yet | To be confirmed |
| Keys, for drafts and fogged glass | Warmer rooms / a room that holds its warmth | The same: a general benefit without a figure | None yet | To be confirmed |
| Button | Meet Rick, our owner | Build plan. His film is labeled "Rick Wuest, President" | Company | To be confirmed: owner, president, or both |
| Rick's captions | `video/rick-story.vtt` | Written from the sound of the film | Company film | Not yet checked by a person |

## Still empty

- **Customer reviews.** Copy two or three window reviews word for word from [the reviews page](https://www.thompsoncreek.com/about-us/reviews/) into `quotes` in `js/copy.js`, with the first name, last initial and town as shown there, and the source. Never shorten one in a way that changes what it says.
- **Average rating and the site it comes from.** The website names neither.
- **The last day of the offer.** `offerExpires` in `js/config.js`, and one date for each mailing in `drops`.
