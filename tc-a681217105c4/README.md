# Thompson Creek gift page

This is the page a homeowner sees after scanning the QR code on the postcard. They open
a gift box, try three things on a window, unlock **Buy one, get one 40% off**, and ask
for a free estimate.

The link: https://prompt-design-portfolio.github.io/REV_AUTOPO/tc-a681217105c4/

- **It stays in preview until five settings are filled in** (see the table below). Until
  then the form can be tried, but nothing anyone types is sent anywhere.
- **The link is hard to guess, but not locked.** Anyone who has it can open the page.
  Search engines are asked to leave it out.
- **Everything in this repository is public**, this file included. Never add customer
  names, addresses, phone numbers, passwords or a list of gift codes.

## Change the words

Every setting is in one file, `js/config.js`.

1. Sign in to GitHub and open `tc-a681217105c4`, then `js`, then `config.js`.
2. Choose the pencil (**Edit this file**).
3. Change only the words between the quotation marks. Keep the marks and the comma after
   them. Inside a sentence, use `'` and not `"`.
4. Choose **Commit changes**, then **Commit changes** again. If GitHub asks where, choose
   the `main` branch.
5. Wait up to 10 minutes, then open the page again to check it.

If the blue `Preview` bar comes back after a change, or your change does not show, a
quotation mark or comma is usually missing. The page then ignores the whole file, and **no
request is sent until it is fixed**. Open `config.js`, choose **History**, open the version
before yours, copy all of it, and paste it over the current one.

| Setting | What it does | If it is empty |
| --- | --- | --- |
| `leadEndpoint` | Where estimate requests are sent | Page stays in preview |
| `consentText` | The sentence above the send button, word for word from legal | Page stays in preview |
| `offerTerms` | The conditions of the offer. Aim for 20 words, never over 30 | Page stays in preview |
| `offerExpires` | Last day of the offer, written like `2030-01-31` | Page stays in preview |
| `privacyUrl` | Link to the privacy policy | Page stays in preview |
| `phone` | Shows "Or call us" under the form | Shows nothing |
| `licenseLine` | Contractor license numbers | Shows nothing |
| `eventsEndpoint` | Where step counts are sent | Nothing is counted |
| `features` | One line for each window feature, 12 words or fewer | Shows nothing |
| `variantB` | The words for version B of the postcard | Version A words show |

**Feature lines.** Each one starts with `TO BE CONFIRMED:` and shows only in preview.
When Thompson Creek approves a line, delete `TO BE CONFIRMED: ` and customers will see it.
A line appears when its feature earns the first or second key, so each customer sees two of
the six. The third key opens the gift at once, and its line does not show. To check a line,
choose **Start over** once the gift is unlocked, then try that feature first.

**After the last day of the offer**, the page skips the gift box and opens on the window
with `This offer has ended. You can still request a free estimate.` The estimate form keeps
working, so an old postcard can still bring in a request.

**If a file does not arrive** on a weak connection, the page loads itself again once. If
that does not help, it says `Something didn't load. Please try again.` with a `Try again`
button.

The heading, the offer and the other button names are the approved wording. They are not
in `config.js`.

## Version B of the postcard

Use this to print two versions of the card and see which one does better.

1. In `config.js`, find `variantB`. Fill in `line` (the line under the heading), `button`
   (the first button), or both. Anything left empty shows the version A words.
2. Open the page with `?v=b` on the end of the link to see it.
3. Make the QR codes for those cards from the link that ends in `?v=b`.

You can only compare the two if step counts are turned on (`eventsEndpoint`). Fill in the
version B words before the cards are printed. Until then those cards show, and count as,
version A.

## Go live

1. Get the answers for numbers 1 to 9 and 12 on the launch checklist below.
2. Move the page to its Thompson Creek address (see "Move the page").
3. Fill in the settings at the new address. The blue `Preview` bar disappears by itself once the first five
   in the table are all there.
4. Open the link with `?c=TEST` on the end. Send a request with your own name and number.
   **Check that it arrived**, with the code `TEST`, where requests are supposed to go.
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
- [ ] 3. **Offer terms, what "one" means, and the expiry date.** The same words on the page
  and the card.
- [ ] 4. **The consent sentence and the privacy link**, word for word from Thompson Creek's
  legal team. Ask them two more things: does the form need a tick box (it has none now), and
  does the privacy policy cover step counts that carry a card's code?
- [ ] 5. **Final approval of the wording** on the page and the card from marketing or legal,
  `gift`, `This one's on us` and `Something didn't load. Please try again.` included.
- [ ] 6. **License line and phone number.**
- [ ] 7. **A confirmed line for each window feature.**
- [ ] 8. **Real window dimensions** for the 3D window. Until then it is drawn by eye.
- [ ] 9. **The Thompson Creek web address and short link**, before any code is printed.
- [ ] 10. **New QR codes on both sides of the card.** The ones on the current artwork are
  for testing only.
- [ ] 11. **New box and window pictures for the card**, so it matches the finished page.
- [ ] 12. **How the caller will know which offer to honor**, and who calls.
- [ ] 13. **Tests on your own phone and one Android phone.**

**For the person who sets up numbers 1 and 2:**

- Estimate requests arrive as one JSON `POST` from the customer's browser, with `name`,
  `phone` (10 digits), `bestTime` (can be blank), `code` (blank if the link had none) and
  `submittedAt`. The address must allow cross-origin requests from the page's address,
  `Content-Type` header included. Any reply in the 200s within 15 seconds counts as
  received.
- Step counts arrive as JSON text sent with `sendBeacon`: `step`, `code`, `visit` (a random
  number), `time` and `variant` (`a` or `b`). Never a name or phone number.

## Move the page

1. Copy this whole folder, with everything in it, to the new address. The address must
   start with `https://`.
2. Give this to whoever runs the new address, and ask them to confirm both points:
   - Send `Cache-Control: no-cache` with every `.html`, `.js`, `.css` and `.json` file.
     Without it, phones that have seen the page can keep old terms, dates or consent wording
     for days after you change them.
   - Check that `.glb`, `.webp`, `.woff2` and `.m4a` files open at the new address. Some
     company servers refuse file types they do not know. The page then loses its 3D,
     pictures, lettering or sound.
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

Open the box, try a few features and unlock the gift. Then take a screenshot and note
which phone it was. To go again on the same phone, choose **Start over**. It appears once
the gift is unlocked.

## Licenses

`LICENSES.md` lists what was made by others and its license. Keep it with the folder.
