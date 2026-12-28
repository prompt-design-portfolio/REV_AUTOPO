# Measurement: what the gift page counts, and what to do with it

The page counts steps, such as opening the box or sending a request. It never counts who somebody is. **Nothing is counted in preview, or while `eventsEndpoint` in `js/config.js` is empty.**

## In short

1. Put a different link on each thing you send out. The link says which card, which mailing and which version.
2. Fill in `eventsEndpoint`. The Google script in [`docs/email-receiver`](email-receiver/README.md) takes the counts, at the same address as the leads, and adds them up in a sheet called `Numbers`.
3. Compare two versions of one thing at a time.
4. Judge by requests and appointments for each 1,000 homes mailed. Key 1 and the unlock only tell you where people stop.

## The link

```
https://the-address-of-the-page/?c=K7M2QX&d=spring1&v=b
```

| In the link | What it says | If it is missing |
| --- | --- | --- |
| `c` | The code of one home. Random, and never looked up by the page | No code. The page offers a small `Have a gift code?` box, for people who type in the address from the card |
| `ch` | How they came: `mail`, `email`, `id` (Informed Delivery), `ref` (shared by a neighbor) | `mail` if there is a code, otherwise `direct` |
| `d` | The mailing, such as `spring1` | Empty |
| `v` | The version of the page, a name from `versions` in `js/config.js` | Version `a`, the normal page |
| `plain=1` | Pictures instead of live 3D, to see whether 3D is worth it | Live 3D, or pictures if the phone cannot show it |

- **Only letters, digits, `_`, `.` and `-` count,** and 64 of them at most. Everything else in a value is left out.
- **Everything else in the link is ignored,** such as `usps_mid` and `usps_sn`, which the Postal Service adds to Informed Delivery links.
- **No link changes the offer.** Everyone gets the same price and the same terms.

| Where the link goes | What to put on the end |
| --- | --- |
| The QR code on a card | `?c=CODE&d=spring1` |
| The email to the same home | `?c=CODE&ch=email&d=spring1` |
| Informed Delivery, the same for every home | `?ch=id&d=spring1` |
| Trying it out | `?c=TEST` |

## Trying it out: `?c=TEST`

The link with `?c=TEST` goes all the way, on the live page too. The request arrives with `test` as `true`, its brief starts with `THIS IS A TEST`, and the Google script starts the subject of the email with `TEST`. The counts carry the code `TEST`, and the sheet called `Numbers` leaves them out.

## What each count carries

One small message for each step, sent as JSON text with `sendBeacon`:

```json
{
  "step": "opened",
  "code": "K7M2QX",
  "visit": "0b9f7c1e-8f0e-4a53-9d53-5a3f1f6f2c11",
  "time": "2030-01-15T14:03:22.418Z",
  "variant": "a",
  "channel": "mail",
  "drop": "spring1",
  "concern": "drafts",
  "plain": false
}
```

| Field | What it is | Can be empty |
| --- | --- | --- |
| `step` | One of the steps below | No |
| `code` | The home's code from the link, or typed into the gift-code box | Yes |
| `visit` | A random number, made new each time the page is opened. A request for an estimate carries the same one | No |
| `time` | By the clock of their phone, in UTC | No |
| `variant` | `a`, or the name of the version they saw | No |
| `channel` | `mail`, `email`, `id`, `ref` or `direct` | No |
| `drop` | The mailing | Yes |
| `concern` | What they would fix first: `drafts`, `noise`, `looks`, `clean`, `old`, `fogged` or `looking` | Until they answer |
| `plain` | `true` when the link asked for pictures instead of 3D | No |

**Never a name, a phone number or anything typed into the form.** Nothing is kept on the phone for counting. A request for an estimate does connect a name to a `visit`, so the privacy policy has to say so.

## The steps

Each is counted once in a visit, however often it happens. `Start over` begins a new count in the same visit.

**The way through the page**

| Step | When |
| --- | --- |
| `arrived` | The page is there |
| `opened` | They opened the box |
| `question_shown` | The gift tag with the question came down |
| `question_answered` | They tapped an answer. `concern` is filled in from here on |
| `key1`, `key2`, `key3` | They earned a key |
| `unlocked` | The gift opened: the price is cut in half |
| `form_opened` | The form is open |
| `form_sent` | The request arrived. This one counts |

**On the side**

| Step | When |
| --- | --- |
| `skipped_to_form` | They went to the form before the unlock |
| `promise1`, `promise2`, `promise3` | The promise that came with a key was on the screen |
| `proof_seen` | The ratings line or a review was on the screen |
| `form_error` | The form asked them to correct their name or number |
| `send_failed` | They sent the form, but nothing came back. **Look into it the same day** |
| `call_tapped`, `schedule_tapped` | They tapped the phone number, or the link to pick a time |
| `share_tapped` | They tapped `Send this gift to a neighbor`. Whether it was really sent is not known. Visits and requests that come from it have `ch=ref` |
| `code_added` | They typed in a gift code. From here on their counts carry it |
| `no_3d` | Their phone could not show live 3D, so they got pictures |
| `color_picked` | They gave the outside of the window a color |
| `house_seen` | They tapped `See it on a home` and saw the window on a whole house |
| `yours_chosen` | They picked a grid or a color in `Make it yours`, after the unlock |
| `yours_skipped` | They tapped `Skip this`, or `Done` without picking anything |
| `people_opened` | They opened `Meet us` |
| `rick_played`, `rick_whole`, `rick_skipped`, `rick_finished` | Rick: started, whole story, stopped early, heard to the end |
| `install_opened`, `install_finished` | The installation film |
| `warranty_opened` | The warranty page |

## The funnel

```
homes mailed → arrived → opened → question_answered → key1 → key2 → key3 → unlocked → form_opened → form_sent → appointment → sale
```

- **The first and the last two are not on the page.** Homes mailed comes from your mailing list, appointments and sales from the CRM. `code` ties them together.
- **People who go straight to the form are fine.** They skip steps in the middle, so `form_sent` can be higher than what the steps before it suggest.
- **Count homes and not only visits.** Somebody who opens the page twice is two visits and one `code`.

**Where a drop usually points**

| Many stop between | Look at |
| --- | --- |
| `arrived` and `opened` | How long the page takes to load, and the first screen |
| `opened` and `question_answered` | The question |
| `question_answered` and `key1` | Whether they see how to move the window |
| `key1` and `key3` | The game is too long, or the moves are not fun |
| `unlocked` and `form_opened` | The offer card |
| `form_opened` and `form_sent` | The form. Then compare `form_error` and `send_failed` |

## Comparing two versions

1. In `js/config.js`, under `versions`, give the version a name and change **one** thing: `line`, `button`, `question` or `headStart`. The preview bar warns if a version changes more.
2. Print half of the cards with `&v=b` in their link. Decide which half by chance, **before** printing, and mail both on the same day. The page never decides by chance: the same card shows the same thing every time.
3. Decide what counts as better before the first card is out: appointments kept for each 1,000 homes mailed.
4. Wait until enough people have answered. With a few requests on each side, the difference is luck.

Version `b` cards show the normal page, and count as `a`, for as long as `b` is empty or still says `TO BE CONFIRMED`. Fill it in before the cards are printed.

## In the Google Sheet

- **`Steps`** has one row for each count, in the order they came in.
- **`Numbers`** adds them up each time the sheet is opened. While it is open, choose **Gift page**, then **Update the numbers**. It shows visits, shares out of 100, homes, and requests by what people would fix first, for everyone, for each way they came, and for each mailing and version if there is more than one.
- **`Numbers` is written new each time.** Put notes and charts of your own on another sheet.
- **It is meant for trying things out and for a small first mailing.** Google limits how many messages a script can take at the same moment, and a count that does not get through is lost. Requests are not lost that way: the page asks the customer to try again. For 20,000 homes, have IT take the counts as well.

## For the person who builds the receiver

- Accept a `POST` of up to 2 KB with `Content-Type: text/plain`. Any answer will do: the page does not wait for it, and it does not try again.
- Store what you do not know yet. New steps and fields may be added, and none of these will change its meaning.
- Use `received at` by your own clock for anything that depends on time.
- Leave out `code` = `TEST`, in any case, when you add things up.
