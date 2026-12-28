# Thompson Creek gift page

This is the page a homeowner sees after scanning the QR code on the postcard. They open
a gift box, answer one question about their windows, move three parts of a window with a
finger, unlock **half price per window**, and ask for a free estimate. After that they are back at the window, where they can
hear from Rick, watch an installation and read the warranty.

The link: https://prompt-design-portfolio.github.io/REV_AUTOPO/tc-309937929a42/

This is version 2. The first version stays as it was, in its own folder, until Thompson Creek
decides to replace it.

- **It stays in preview until four settings are filled in** (see the table below). Until
  then the form can be tried, but nothing anyone types is sent anywhere.
- **The link is hard to guess, but not locked.** Anyone who has it can open the page.
  Search engines are asked to leave it out.
- **Everything in this repository is public**, this file included. Never add customer
  names, addresses, phone numbers, passwords or a list of gift codes.

## Change the words

Every setting is in one file, `js/config.js`. The words are in a second one, `js/copy.js`: the
question, its answers, the three promises, the offer card, the proof beside each button, and the
lines on the form. Both are changed the same way. Where each fact about the company comes from is
listed in `docs/content-sources.md`.

1. Sign in to GitHub and open `tc-309937929a42`, then `js`, then `config.js`.
2. Choose the pencil (**Edit this file**).
3. Change only the words between the quotation marks. Keep the marks and the comma after
   them. Inside a sentence, use `'` and not `"`.
4. Choose **Commit changes**, then **Commit changes** again. If GitHub asks where, choose
   the `main` branch.
5. Wait up to 10 minutes, then open the page again to check it.

If the blue `Preview` bar comes back after a change, or your change does not show, a
quotation mark or comma is usually missing. The page then ignores the whole file you changed:

- **A mistake in `config.js`** puts the page back in preview, and **no request is sent until it
  is fixed**.
- **A mistake in `copy.js`** takes away all the words in that file, the question and the promises
  included. The rest of the page and the form keep working.

To go back, open the file you changed, choose **History**, open the version before yours, copy
all of it, and paste it over the current one.

| Setting | What it does | If it is empty |
| --- | --- | --- |
| `leadEndpoint` | Where estimate requests are sent | Page stays in preview |
| `consentText` | A consent sentence above the send button, word for word from legal | Only the privacy link stands there |
| `offerTerms` | The conditions of the offer. Aim for 20 words, never over 30 | Page stays in preview |
| `price` | The regular price of a window and the price the gift brings it down to (see "The gift as a price") | The offer is `Half price per window`, without an amount |
| `financing` | The plan behind the monthly price: years, rate and the smallest order (see "The gift as a price") | No monthly price |
| `offerDays` | For how many days the offer is good after somebody claims it. No date shows on the page, and the request says the last day to honor it. The words are under `limit` in `js/copy.js` | Needs `offerExpires` instead, or the page stays in preview |
| `offerExpires` | One last day for everybody, written like `2030-01-31`. It takes the place of `offerDays` | `offerDays` counts |
| `drops` | A last day for each mailing, when they end on different days (see "Mail drops") | Every card uses `offerExpires` or `offerDays` |
| `privacyUrl` | Link to the privacy policy | Page stays in preview |
| `phone` | Shows "Or call us" under the form and on the thank-you screen | Shows nothing |
| `callPromise` | When somebody will call, in one short sentence. Shown only while the phones are open, and not to somebody who picks another time of day | Shows nothing |
| `callHours` | When the phones are open, in Eastern time, and the holidays. Outside them the page says when you open again. Somebody who picked a time is told that time instead | The promise shows at every hour |
| `scheduleUrl` | A page where people pick a time themselves. Adds `Pick a time instead` under the form | Shows nothing |
| `labels` | The names of the three fields on the form | The usual names |
| `pageVersion` | Goes along with every request. Raise it with each change you publish | Sent empty |
| `licenseLine` | Contractor license numbers | Shows nothing |
| `eventsEndpoint` | Where step counts are sent: with the Google script, the same address as `leadEndpoint`. In preview nothing is counted. See `docs/measurement.md` | Nothing is counted |
| `rick` | Rick's button, his film, and the part of it that plays first for each answer (`chapters`). Change `enabled` to `false` to take him away | No button |
| `installVideo` | The film behind `Watch an installation` | No button |
| `warranty` | The `Our warranty` button. Change it to `false` to take it away | No button |
| `yours` | `Make it yours`: a grid and a color, offered after the unlock. Change it to `false` to take it away | Nothing is offered |
| `headStart` | Shows the opened box as a finished first step beside the keys. Change it to `false` to start at zero | |
| `versions` | Versions of the page to compare, each with one change | Everyone sees the normal page |

**Lines that wait for approval.** Every new line starts with `TO BE CONFIRMED: ` and shows only
in preview, without those words. The `Preview` bar says how many are left. When Thompson Creek
approves a line, delete `TO BE CONFIRMED: ` and customers will see it. **A setting that is still
to be confirmed counts as empty**, so a draft consent sentence can never turn the form on.

## The question and the three promises

Once the box is open, a gift tag asks `What would you fix first about your windows?` The answer
decides four things: what is wrong with the window, if anything, until the first move puts it right, which three
moves are suggested, in which order, and what is said before and after each move.

- **Their trouble shows on the window.** Cold air blows in, dirt lies on the glass, the glass is
  fogged, or noise comes in from the street. The first suggested move puts it right in front of their eyes.
  The frame itself is always new and white: `How they look` and `They're old or hard to open` show no trouble. The words beside it are `see`. Phones without live 3D see the same thing on pictures, which
  `node tools/pictures.mjs` makes. It takes about two minutes, and needs Playwright and Python with Pillow.
- **Every move talks about their answer.** Each answer has three `keys` in `js/copy.js`: `move`, the
  part; `promise`; `ask`, said before it is moved; and `line`, said when its key is earned. The other
  four moves have one line each under `also`, for people who choose their own way.
- **Words never run ahead of the window.** Someone may start with another move, and then their trouble
  still shows. Until the right part has been moved (`js/cures.js` says which), only the moves listed under
  `anytime` use the words of that answer. The rest use the words of `Just looking`. If you change a line so
  that it says the trouble is gone, take its move out of `anytime`.
- **Every key is a promise**: Comfort, Beauty or Peace of mind, one each. A move out of turn brings the
  promise that suits that part, unless they have it already. Then the key comes with its line alone.
- **Everyone gets the same offer**, whatever they answer. `Just looking` is an answer too, and
  `Get my free estimate` still skips it all.
- **The answer stays on the phone only until the tab is closed.** Someone who comes back later is
  asked again and keeps the keys they had.
- **If a line is not approved** when the page goes live, that line is left out and the rest works.
  The question itself shows once its heading and at least two of the answers are approved, not
  counting `Just looking`.
- **Words to check with care:** `50 years` is true of the 7900 double-hung on this page, so every
  line says `this window`. The answer about noise makes no claim about noise, and on the window a
  little of the noise stays after the sash is closed.

After changing a line, run `node --test tests/` from the main folder if you can. It checks that
no line is too long, makes a promise we must not make, or pushes the panel out of place.

## The gift as a price

While `price` is filled in and approved, the regular price hangs on the window on a paper tag from the
first move to the third key. At the unlock the same price stands large on the card, a cut goes through
it, and the new price counts down into its place. The small tags and the form then say both prices.

- **The offer is half price per window.** It replaced the offer on the first cards in December 2026.
  As long as a price, or one of the lines `regular`, `yours`, `each` or `note` in `js/copy.js`, is empty
  or still to be confirmed, customers see `Half price per window` without an amount.
- **The regular price has to stay real:** a price at which this window was openly offered, for a
  reasonably long time, recently (16 CFR 233.1). If it changes, change it here too.
- `note` says for which window the price is. It stands right under the price and on the form.
- `You save` is worked out from the two prices. Everyone gets the same ones, whatever they answer.
- The postcard has to carry the same offer as the page.

**The gift price by the month** comes last: `or $15.90 a month`, right under the new price, then on the
small tags, on the form and in every request.

- **The page works it out** from `financing` in `js/config.js`: 15 years at 10.99% APR, equal payments,
  nothing down. $1,400 is $15.90 a month, and the smallest order, four windows at $5,600, is $63.61.
- The words are under `monthly` in `js/copy.js`. Customers see a monthly price only when all three lines
  are approved, because an advertised payment has to have its rate, its payments and its down payment
  beside it (12 CFR 1026.24).
- To take it away, change it to `financing: null`.

## The offer card

The card says, in this order: the customer's answer said back in one line, the offer, `Do it once.
Covered for 50 years.`, the terms with the last day, the green button, and the proof.

- **The offer and the terms are the same for everyone.** Only the first line follows the answer.
- **`Do it once. Covered for 50 years.` shows only together with `onceNote`**, the line that says
  for which window it is true. Approve both or neither.
- **Proof** shows on the card, beside the other claim buttons and on the form. An empty line shows
  nothing. An average rating shows only with the name of the site it comes from.
- **Reviews** go in `quotes`, word for word, with `…` where something is left out. One shows on the form
  only if its text, name and source are all filled in. The one that fits the customer's answer comes first.
- **The photos beside them** are the customers' own, cut so that no house number, car or person is on
  them. Customers see one only after its `TO BE CONFIRMED: ` is taken off: ask that customer first.

## The form and the thank-you screen

The form asks for three things: a name, a mobile number and the best time to call. Under the button
stand the call promise, the phone number, a link to pick a time and three steps under `What happens
next`. The steps are in `js/copy.js` under `next`. Anything empty is not there.

Once the request is in, the form makes way for a thank-you screen: the same steps, the promise and
the number, and Rick, the film and the warranty for whoever has a minute. In preview it says that
nothing was sent.

- **What goes along with a request** is in `docs/lead-receiver.md`, for the people who build the
  other end: what they would fix first, what they tried and watched, the exact consent sentence and
  offer they saw, and a `brief` of three or four lines for the caller.
- **The last line of the brief** is something to open the call with. There is one for each answer,
  `opener` in `js/copy.js`. It is never on the page.
- **The last day** can pass while the page stays open on a phone. The page then starts again and says
  that the offer has ended, and a form that is open says so without losing what was typed.
- **Robots.** A field that nobody can see and a minimum of five seconds catch most of them. The page
  sends those requests too, with the reason in `suspect`, because a phone that fills in forms by
  itself can look like one.

## From one key to the next

- **After a key** a wide green button takes the place of the slider and goes to the next move: `Next: try the locks`. After the third
  key it says `Unlock my gift`. Nobody has to tap it: after the third key the page goes on by itself once the line has been
  there long enough to read. On small phones there is no room for the button beside the colors, so the green tile leads there.
- **The words are under `onward` in `js/copy.js`**, one for each move. A move without approved words shows no button, only the green tile.
- **The price tag** drops in large and then makes itself small on phones, so that it does not hide the window. On the smallest
  phones a label that would end up behind the tag is left out.
- **The form** starts with the heading (`trust.heading`), then name, number, time, consent and the button. The small print, the next
  steps and the reviews are below the button.

## Send this gift to a neighbor

After a request is sent, the thank-you screen offers `Send this gift to a neighbor`. The same words stand under the window once
the gift is unlocked, except on low screens (the smallest phones, a phone held sideways), where the window needs the room.

- **A tap opens the phone's own list of ways to send**: a message, an email and so on. A computer, or an app without such a
  list, copies the message and the link instead. If even that is not allowed, the link shows, ready to copy by hand.
- **The neighbor gets a gift box of their own** with the same offer. They are not asked for a gift code.
- **The link says nothing about the sender.** It has `ch=ref`, the mailing and the version, and never the code of the card.
  Your caller reads `A neighbor shared it` in the brief.
- **Nobody gets anything for sending it**, and no line may promise that. Ask a lawyer before you ever change it.
- **The words are under `neighbor` in `js/copy.js`.** The message goes out in the sender's name. The button shows on a live page
  once `button`, `message`, `copied` and `byHand` are approved, and goes away when the offer has ended.

## Mail drops

When mailings end on different days, give each one a short name and put its last day in `drops`:
`"spring1": "2030-01-31",`. The links on those cards then need `d=spring1` in them, like
`?c=ABC123&d=spring1`. A link without a drop, or with one that is not in the list, uses
`offerExpires` or `offerDays`. **Never move a date once the cards are printed.** After the last day only the cards
from that mailing say the offer has ended.

**After the last day of the offer**, the page skips the gift box and opens on the window
with `This offer has ended. You can still request a free estimate.` The estimate form keeps
working, so an old postcard can still bring in a request.

**If a file does not arrive** on a weak connection, the page loads itself again once. If
that does not help, it says `Something didn't load. Please try again.` with a `Try again`
button.

The heading, the offer and the other button names are the approved wording. They are not
in `config.js`.

## The keys

The opened box counts as the first step, and shows beside the three keyholes. Tapping a button
earns no key. It brings that part of the window up close, and the customer moves it all the way, with the round handle on the window or with the slider under
the buttons: slide the sash up, pull it in to tilt, slide across both locks, pull the glass
apart, close the sash onto its seal, swipe across to add the grid, or pick a color for the outside. Any
three of the seven unlock the gift. The third promise stays up for about three and a half seconds before the lights
go down, and a tap goes on at once. `Get my free estimate` still goes straight to the form.

## The color of the outside

`Color` turns the window around and shows it from outside. One tap on a color paints it, and earns the key. It starts in white, with
`White` picked, and a tap on `White` counts as a choice too. The inside stays white.

- **`See it on a home`** stands in the middle under the window, just above the keys, and lights up after the first pick. A tap brings the house: the wall forms
  around the window, the camera goes back until the whole house stands there, and the color runs across all its windows. Nothing comes by itself, and
  whoever goes on without it loses nothing. The words are `home` and `house` under `color` in `js/copy.js`. Without `home` there is no button.
- **On the house** a color or a grid of `Make it yours` shows at once, `Change the house` goes to the next home, and `Back to the window`
  leads back. The two are the halves of one bar, on one line, in the same place. On very short screens the picture is on the left and the
  buttons are on the right, one above the other (`lay` in `js/onhome.js`). The price tag is drawn up while the house is there. After the third key, looking at the house gives a few seconds more before the price.
- **The four homes are drawn by code**, without a photo or a model of a real place: `js/stage/homes.js` has their shapes and colors in
  meters, `js/stage/home.js` how they are drawn. They are made when somebody goes outside for the first time, a little in every frame.
- **Phones without 3D** see the same homes on pictures in `img/home/`, about 70 KB for each home. After a change to a home, run
  `node tools/pictures.mjs homes` from the main folder and look at what it makes.

- **The colors are under `color` in `js/copy.js`**: a name, and the shade on the screen. The shades are
  matched by eye, so the line under them says that they are approximate. Compare them with real samples.
- **A new color or another shade** needs a new picture for phones without 3D. Run
  `node tools/pictures.mjs color` from the main folder and look at what it makes in `img/still/`.
- **The last color they picked goes along with the request**, by its name, and the caller reads it in the brief.
  It is what they liked on the screen, not an order. It is forgotten when the tab is closed.
- **While no color name is approved**, a page that is live has no `Color` button, and six moves.

## Large text

Many people make the text on their phone larger. When the panel then leaves too little room for the window, it gives things
up in this order, only as far as needed: the names under the small buttons return to their usual size, the rows move
closer together, the ways to other pages go, then the line with the reviews, then the price tag returns to its usual size. Beside the window, on a phone on its
side, it scrolls if it is still too tall (`fitPanel` in `js/main.js`, checked by `tests/large-text.test.mjs`).

## Make it yours

Once the gift is unlocked, the panel offers `Make it yours` right under the price. One tap opens it, and `Skip this` takes it
away. The green button stays in its place all the time, and the card with the price comes first, as before.

- **What there is to pick:** a pattern (Colonial, Prairie, French or no grid), a style (Flat, Contoured or SDL) and one of the six
  outside colors. The color is the same one as in the `Color` move: picked in one place, it is picked in the other.
- **The bars are built to the size of the glass** in `js/stage/grids.js`. `PATTERNS` says where they run and `SHAPES` how they are
  formed. The places follow what Thompson Creek's website says about each pattern. **Compare them with a real product drawing, French first.**
- **What they picked goes along with the request**, by name, and the caller reads it in one line. Nothing is said if they picked
  nothing. It is what they liked on the screen, not an order, and it is forgotten when the tab is closed.
- **Phones without 3D** show every pattern, style and color from outside, on pictures made by `node tools/pictures.mjs yours`. Run it
  again after a change to a color, a pattern or a style. The pictures of the moving parts keep the first grid, and a line says so.
- **To take it away**, change `yours` in `js/config.js` to `false`. The words are under `yours` in `js/copy.js`. On a live page it
  shows only once `title`, `skip`, `done`, `pattern`, `style`, one pattern and one style are approved.

## Hear from Rick, the installation film and the warranty

**When they show.** All three are there from the first key on. On a phone one button at the top,
`Meet us`, opens them in the place of the tiles, and the keys stay. On a tablet or a computer they
stand in the panel. They come back beside the claim button after the unlock and, larger, after the
form. Until `meet` in `js/copy.js` is approved, that button is Rick's, as it was in version 1.

- **Rick starts with the part that fits the answer**, 30 to 40 seconds, then the way back to the
  window and `Hear the whole story`. The parts are in `chapters` in `js/config.js`: where each one
  begins and ends in the film. An answer that is left out there gets the whole film at once, and so
  does everybody until `whole` in `js/copy.js` is approved.
- **The whole film** tells the company story in 3 minutes 34 seconds. It starts at his first word,
  so the title card before it is left out. He stands in the room when he is on camera. The
  old photographs and the factory film show on a screen in the same place. The original film
  has four shots from a second camera at his side, where he looks past the customer. While he
  says those words the screen shows what he is talking about instead, out of the same film.
  His voice is untouched. Nothing of the
  film is loaded until someone taps his button, and he earns no key.
- **The words under him** are in `video/rick-story.vtt`. They were written down from the
  film and are **not yet checked by a person** (number 14 below). To correct one, open the
  file on GitHub, choose the pencil and change only the words, not the lines with the times.
- **The installation film** is 29 seconds with no sound. It plays behind one of our windows:
  the sash slides up to start it. The five tiles and the slider move through the work, and
  the words over them are in `js/install.js`. At the end the first and the last moment of
  the film lie over each other, and a round handle compares the two.
- **The warranty page** is about one window only, the 7900 double-hung with the 50-year
  warranty. It opens with a plain summary, whose two lines are in `js/copy.js` and show only
  together. The terms under it are in `js/warranty.js` and come word for word from the Warranty
  Quick Reference and the Buyer Protection Guarantee. If a term changes, change it there.
  `What is not covered`, `How to claim or transfer` and the guarantee open with a tap.

## Measuring, and comparing two versions

What the page counts, the links for each mailing, the `?c=TEST` link and how to compare two versions are all in
[`docs/measurement.md`](../docs/measurement.md). In short:

- **Links:** `?c=CODE&d=spring1` on a card, `&ch=email` in the email, `?ch=id&d=spring1` for Informed Delivery.
- **Versions:** under `versions` in `config.js`. Open the page with `?v=b` on the end to see version b, and use that same
  ending in the QR codes for those cards. Fill it in before the cards are printed: until then they show, and count as, the
  normal page.
- **`Have a gift code?`** shows on the first screen when the link has no code in it, for people who typed the address
  from the card. The words are under `code` in `js/copy.js`. A code changes nothing on the page. It goes along with the request.
- **Pictures instead of live 3D:** add `?plain=1`. It is the same page: the opening, the question, their trouble on the window, the
  colors, the offer and the form. A phone that cannot draw the 3D gets this version by itself.
- **Does hearing from Rick help?** Compare the visits that have `rick_played` with the ones that do not, and see which
  reach `form_sent` more often.

## Go live

1. Get the answers for numbers 1 to 9, 12 and 14 to 17 on the launch checklist below.
2. Move the page to its Thompson Creek address (see "Move the page").
3. Fill in the settings at the new address. The blue `Preview` bar disappears by itself once the first five
   in the table are all there.
4. Open the link with `?c=TEST` on the end. Send a request with your own name and number.
   **Check that it arrived**, marked as a test, where requests are supposed to go.
5. Make the QR codes. Follow `tools/gift-qr/README.md` in this repository.
6. Scan the printer's proof with an iPhone and an Android phone. Go all the way to the
   thank-you message on both.
7. Approve the print run.

To stop taking requests, empty `leadEndpoint`. The page goes back to preview, and anyone
who opens it sees the `Preview` bar.

## Launch checklist

- [ ] 1. **Where estimate requests go.** It must accept a request from a public web page
  without a secret key, answer yes or no, and filter out junk itself.
- [ ] 2. **Where step counts go**, or a decision to leave them off.
- [ ] 3. **The two lines about the time limit and the two about the monthly price** in
  `js/copy.js`: is 10.99% the APR with any lender fee counted, and is it nothing down? The
  price, the window, the minimum of four and the 30 days are confirmed. The same words on
  the page and the card.
- [ ] 4. **The privacy link.** Corey decided on December 28, 2026 to leave the consent sentence out.
  Without one, call the people who ask for an estimate by hand: no automatic calls, recorded messages
  or marketing texts. If one is wanted later, it goes into `consentText`. One question
  is open: does the privacy policy cover step counts that carry a card's code, and a request that says
  what the person did on the page?
- [ ] 5. **Final approval of the wording** on the page and the card from marketing or legal,
  `gift`, `This one's on us` and `Something didn't load. Please try again.` included.
- [ ] 6. **License line and phone number**, with a license number for every state that is mailed.
- [ ] 7. **The lines in `js/copy.js`**, each compared with its page in `docs/content-sources.md`.
- [ ] 8. **Real window dimensions** for the 3D window. Until then it is drawn by eye.
- [ ] 9. **The Thompson Creek web address and short link**, before any code is printed.
- [ ] 10. **New QR codes on both sides of the card.** The ones on the current artwork are
  for testing only.
- [ ] 11. **New box and window pictures for the card**, so it matches the finished page.
- [ ] 12. **Who calls, and how fast.** The page promises 10 minutes during `callHours`. Check
  those hours, and put the holidays in `closed`.
- [ ] 13. **Tests on your own phone and one Android phone**, Rick's sound included.
- [ ] 14. **Rick's captions: not yet checked by a person.** Someone should watch the film
  once and read along in `video/rick-story.vtt`. Three places to listen closely: `they'd buy
  from us` at 0:49, `Thompson Creek has been committed` at 2:05 and `low cost` at 3:07.
- [ ] 15. **The warranty page**, read by whoever looks after the warranty. Confirm that it is
  meant for customers, that the 7900 double-hung carries every 50-year line on it, and that
  the claim address is current.
- [ ] 16. **The Buyer Protection Guarantee beside this offer.** It promises every consumer
  `the same applicable discounts and rebates on the same scope of work on the same day`.
  Marketing or legal should confirm that this fits an offer that is mailed to some homes.
- [ ] 17. **The end of Rick's film** shows a phone number and `thompsoncreek.com`. Confirm
  that both are the ones you want postcard customers to see.

**For the person who sets up numbers 1 and 2:**

- Everything about estimate requests is in `docs/lead-receiver.md`: what arrives, what to
  answer within 15 seconds, how to let the browser in, the alert to the callers and what to keep.
- Everything about step counts is in `docs/measurement.md`: what each one carries and every step. The small Google
  script in `docs/email-receiver` takes both.

## Move the page

1. Copy this whole folder, with everything in it, to the new address. The address must
   start with `https://`.
2. Give this to whoever runs the new address, and ask them to confirm both points:
   - Send `Cache-Control: no-cache` with every `.html`, `.js`, `.css` and `.json` file.
     Without it, phones that have seen the page can keep old terms, dates or consent wording
     for days after you change them.
   - Check that `.glb`, `.webp`, `.woff2`, `.m4a`, `.mp4` and `.vtt` files open at the new address. Some
     company servers refuse file types they do not know. The page then loses its 3D,
     pictures, lettering, sound or films. The server must also let a film be read in parts
     (`Accept-Ranges: bytes`), or iPhones will not play it.
3. In `index.html`, find `og:image`. It is the only full web address in the file. It is the
   picture that shows when someone shares the link. Change the first part to the new
   address and keep the ending, `img/share.jpg`.
4. Replace the test QR code, `img/qr-test.svg`. The one there opens the old address. The
   steps are under "One code on its own" in `tools/gift-qr/README.md`.
5. Tell whoever receives the requests and step counts that the page has moved. They may
   need to allow the new address.
6. From then on, change words and settings in the copy at the new address. Changes made
   here on GitHub will not reach it, unless the new address is set up to use this repository.
7. Leave `leadEndpoint` empty in the old copy, so it stays in preview.
8. Send a test request from the new address and check that it arrived.

## Check speed on a phone

Open the link with `?view=test` on the end. A small dark box appears at the left edge.
Customers never see it.

| It says | What it means |
| --- | --- |
| `fps` | Pictures per second. Around 60 is as smooth as intended. Below 45, the page makes the scene simpler by itself |
| `level` | The quality the page chose for this phone: `high`, `mid` or `low`. `low` is fine on an older phone if it moves smoothly. `pictures` means the phone is showing still pictures and not live 3D |
| `first view` | How long until the first words appeared. 1500 ms is the target |

Measured on a computer that imitates a mid-range phone, December 28, 2026, median of five. The 3D, its models and its
pictures are fetched after the first view:

| Until it is there | On 4G, before | On 4G, now | On slow 4G, before | On slow 4G, now |
| --- | --- | --- | --- | --- |
| Headline, offer line and button | 0.35 s | 0.37 s | 0.42 s | 0.42 s |
| The gift box | 0.86 s | 0.40 s | 1.73 s | 1.14 s |
| A tap opens the box at once. A tap before that is remembered | 0.87 s | 0.91 s | 1.54 s | 1.72 s |

Open the box, try a few features and unlock the gift. Then take a screenshot and note
which phone it was. To go again on the same phone, choose **Start over**. It appears once
the gift is unlocked.

## Licenses

`LICENSES.md` lists what was made by others and its license. Keep it with the folder.
