# The gift emails

Two emails that invite someone to open the Thompson Creek gift page, and one picture for USPS
Informed Delivery. The gift cannot run inside an email, so each email shows a picture of the
box and one button, **Open your gift**, that opens the page.

**Nothing here is ready to send.** Most of the wording still needs a yes from Thompson Creek.

| Folder or file | What it is |
| --- | --- |
| `copy.json` | All the words. The only file you need to change |
| `preview/` | The draft, with a yellow `Draft: not approved` bar. Open `first.html` or `reminder.html` |
| `final/` | The emails to send. It does not exist until every line is approved |
| `images/` | The pictures |
| `build.mjs` | Makes `preview` and `final` from `copy.json` |
| `tests/`, `tools/` | The automatic checks, and the script that made the pictures |

**This repository is public.** Never add a real name, address, email, phone number or mailing
list to it. The list of people stays in the email platform.

## Change the words

1. Open `copy.json` in a text editor, or on GitHub with the pencil (**Edit this file**).
2. Change only the words between the quotation marks on the right. Keep the marks and the
   comma. Inside a sentence, write a quotation mark as `\"`.
3. Lines under `approved` must stay exactly as they are. The build stops if one changes.
4. **To approve a line, delete `TO BE CONFIRMED: ` from the start of it.** Only do this once
   Thompson Creek has said yes to that line.
5. There are up to three choices for each subject and preview line. For one you do not want,
   delete the words and keep the empty marks, like this: `"subject_3": "",`. The first preview
   line that is not empty goes into the email.
6. Make the emails. This needs a computer with Node (free, from nodejs.org) and a copy of this
   repository. In its folder, type:

   ```
   node email/build.mjs
   node email/build.mjs --final
   ```

   The first line makes the draft. The second makes the emails to send. While any line is still
   marked, it makes nothing and lists the lines that need a yes.

The build also stops, and says why, if a line has things like a greeting with a name, a permit,
an energy or tax claim, a phone number, a price or a "hurry". It only knows common phrases, so a
person must still read every line.

Two settings are in `copy.json` too. `picture` is `animated` or `still`. `privacy_link` is `yes`,
or `no` if there is no privacy policy to link to.
`license_line` is empty. Fill it in if the company's license numbers must appear in advertising.

## Load it into an email platform

1. Put the pictures from `final/images` somewhere public that starts with `https://`. Most
   platforms have a place for pictures. All four must keep their names.
2. Make a new email from your own HTML, and paste in all of `final/first.html`.
3. Paste `final/first.txt` in as the plain text version.
4. Copy one line from `final/subject-lines.txt` as the subject. The preview text is already in
   the email, so leave that box empty.
5. Replace each placeholder below, in the HTML, the plain text and the subject. For the ones
   that differ for each person, use your platform's own code for that field.
6. Do the same with `final/reminder.html` and `final/reminder.txt`.

| Placeholder | Put in |
| --- | --- |
| `{{PAGE_ADDRESS}}` | The full address of the gift page, starting with `https://`, with nothing after a `?`. For now: `https://prompt-design-portfolio.github.io/REV_AUTOPO/tc-309937929a42/` |
| `{{CODE}}` | The gift code for that email. Different for each person |
| `{{DROP}}` | A short name for this mailing, such as `drop1`. Letters, numbers and dashes only |
| `{{IMAGE_ADDRESS}}` | The address of the folder with the pictures, without a `/` at the end. For a test: `https://prompt-design-portfolio.github.io/REV_AUTOPO/email/images` |
| `{{OFFER_ENDS}}` | Not used now: the offer is good for 30 days after somebody claims it, without a date. If it ever gets one last day, this stands for that day, written out, such as `January 31, 2030`. The same day as on the page and the card |
| `{{UNSUBSCRIBE_LINK}}` | Your platform's unsubscribe link |
| `{{POSTAL_ADDRESS}}` | The company's postal address. US law requires it |
| `{{PRIVACY_LINK}}` | The address of the privacy policy |

**Before you send:**

- Never add a name or an address to the email or the subject. Matched email addresses are often
  wrong, and the reader may not be the person you expect.
- Turn off open tracking and click tracking in the platform. Many turn it on by themselves. It
  adds a hidden picture and changes the links.
- Leave out everyone who has unsubscribed. From the reminder, also leave out everyone who has
  already asked for an estimate.
- Do not send either email after the offer has ended.
- `This one's on us.` sits above an offer that needs a purchase. Ask legal to look at the two
  together, and at the word `gift`.

## Test it

1. Send both emails to yourself, using your own address where a guide says someone@example.com.
   Use `TEST` as the code.
2. Search the email for `{{`. There should be none left.
3. Tap the picture and the button. Both should open the gift page, with `c=TEST` and `ch=email`
   in the address.
4. Tap **Unsubscribe** and **Privacy policy**.
5. Look at it in the apps people use: Gmail on a phone and on the web, Apple Mail on an iPhone,
   Outlook on Windows and Outlook on the web. In each one, look again in dark mode, with large
   text, and with pictures turned off.
6. Read the plain text version once.

The automatic checks need Node, Playwright and ffmpeg:
`node --test email/tests/email.test.mjs`. They open the emails in a browser, not in real email apps, so
step 5 still needs a person.

The box moves twice, for under 5 seconds in all, and then rests. Some Outlook versions show only
the first picture, which is the whole closed box. In email apps that support it, people who
have asked their device for less motion get the still picture.

## USPS Informed Delivery

Some people get a morning email from USPS that shows the mail on its way to them. A mailer can
add a small picture with a link. USPS calls it a Ride-along Image. Ours is
`images/informed-delivery.jpg`. The words on it are all approved ones, but the tag on the box says
`A gift for your home`, which is on the launch checklist of the gift page.

**The rules, read on December 28, 2026:**

| USPS rule | Ours |
| --- | --- |
| At most 300 pixels wide or 200 pixels high | 300 x 200 |
| JPEG only | JPEG |
| 200 KB or smaller | About 20 KB |
| RGB color, not CMYK | RGB |
| The link starts with `https://`, 255 characters or fewer | Depends on `{{PAGE_ADDRESS}}` |
| The picture is about the offer in the mailpiece, and the link goes straight to its page | The gift page |

Sources, all on usps.com:

- [Mailer Campaign Portal User Guide](https://www.usps.com/business/pdf/informed-delivery-mailer-campaign-portal-user-guide.pdf),
  marked "Draft v1.1", last updated October 29, 2026. "Step 2 - Build" has the size, format, file size, color and
  link length.
- [Interactive Campaign Image Requirements](https://www.usps.com/business/pdf/informed-delivery-campaign-image-requirements.pdf),
  March 2022. The same picture rules.
- [Mailer/Submitter Terms and Conditions](https://www.usps.com/business/pdf/informed-delivery-campaign-mailer-submitter-terms-and-conditions.pdf),
  posted April 2021. The last row of the table.

**The link to enter as the Target URL:** `{{PAGE_ADDRESS}}?ch=id&d={{DROP}}`

- It has no gift code, because USPS takes one link for a whole campaign. The page opens
  without one.
- USPS can add its own numbers for each piece of mail to the link (`usps_mid` and `usps_sn`).
  Choose **No** for "Campaign parameters" unless legal agrees to it, because they can point
  to one household.
- If the address forwards to another one, enter the final address.
- Check the rules again before you submit. USPS changes them.
