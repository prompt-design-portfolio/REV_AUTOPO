# The lead receiver: what Thompson Creek IT needs to build

The gift page sends one request for each homeowner who asks for an estimate. This page says what arrives, what has to be answered, and what should happen next. The page has no server of its own: **until there is a receiver, no lead can come in.** To begin with email, there is a small script in [`docs/email-receiver`](email-receiver/README.md).

## In short

1. Accept one JSON `POST` from the customer's browser.
2. Store it, then answer with any status from 200 to 299 **within 15 seconds**.
3. Alert an appointment setter at once. The target is a first call **within 5 minutes** during calling hours. The page promises 10 (`callPromise`).
4. Record when the first call was made.

Put the address of the receiver in `leadEndpoint` in `js/config.js`.

## The request

`POST`, `Content-Type: application/json`, UTF-8, no cookies and no secret key. The page is public, so a key in it would be public too.

```json
{
  "name": "Sample Person",
  "phone": "5555550123",
  "bestTime": "Morning",
  "code": "K7M2QX",
  "test": false,
  "submittedAt": "2030-01-15T14:03:22.418Z",
  "concern": "drafts",
  "featuresTried": ["seal", "lock", "color"],
  "color": "Bronze",
  "gridPattern": "Colonial",
  "gridStyle": "SDL (simulated divided lite)",
  "promisesSeen": ["comfort", "peace", "beauty"],
  "rickPlayed": true,
  "rickFinished": true,
  "installOpened": false,
  "warrantyOpened": true,
  "channel": "mail",
  "variant": "a",
  "drop": "spring1",
  "visit": "0b9f7c1e-8f0e-4a53-9d53-5a3f1f6f2c11",
  "pageVersion": "2.6",
  "secondsOnPage": 96,
  "consentText": "The exact sentence that was above the button.",
  "offer": "Regular price $2,800. Gift price $1,400 a window, or $15.90 a month. Good for 30 days after you claim it.",
  "offerTerms": "Price for our 7900 double-hung window. Installation included. Minimum of four windows. 15 years at 10.99% APR. No prepayment penalty. $15.90 a month is for one window: 180 payments, nothing down, with approved credit. Four windows are $63.61 a month.",
  "honorThrough": "2030-02-14",
  "callPromise": "We'll call you in the morning.",
  "suspect": [],
  "brief": [
    "Would fix first: drafts and cold rooms. Tried on the window: Seal, Lock, Color. Looked at Rick's story and the warranty.",
    "Made it theirs: Colonial grid, SDL (simulated divided lite) style, Bronze outside.",
    "Call: morning. From: Postcard, mailing spring1, card K7M2QX. They were told: \"We'll call you in the morning.\"",
    "Offer: Regular price $2,800. Gift price $1,400 a window, or $15.90 a month. Good for 30 days after you claim it. Price for our 7900 double-hung window. Installation included. Minimum of four windows. Honor it through February 14, 2030.",
    "Open with: \"You said drafts come first. Which room is the coldest?\""
  ]
}
```

| Field | What it is | Can be empty |
| --- | --- | --- |
| `name` | As typed | No |
| `phone` | 10 digits, no country code | No |
| `bestTime` | `Morning`, `Afternoon` or `Evening` | Yes |
| `code` | The household code on the card, never looked up by the page. **Only letters, digits, `_`, `.` and `-` come through, and 64 of them at most.** Everything else is left out, so choose codes that need nothing else before the cards are printed | Yes |
| `test` | `true` when the card's code is `TEST`, in any case. **Nobody should be called, and it should not be counted.** Everything else works as usual, so the whole way can be tried on the live page | No |
| `submittedAt` | When the button was tapped, by the clock of the customer's phone, in UTC | No |
| `concern` | `drafts`, `noise`, `looks`, `clean`, `old`, `fogged` or `looking` | Yes |
| `featuresTried` | Parts of the window moved all the way: `open`, `tilt`, `lock`, `glass`, `seal`, `grid`, `color` | Yes, `[]` |
| `color` | The last color they gave the outside of the window, by its name. What they liked on the screen, not an order | Yes |
| `gridPattern` | The grid they picked in `Make it yours`: `Colonial`, `Prairie`, `French` or `No grid`. What they liked on the screen, not an order. Empty when they picked none of these | Yes |
| `gridStyle` | The style of that grid: `Flat`, `Contoured` or `SDL (simulated divided lite)` | Yes, also with `No grid` |
| `promisesSeen` | The promises that were on the screen: `comfort`, `beauty`, `peace` | Yes, `[]` |
| `rickPlayed`, `rickFinished`, `installOpened`, `warrantyOpened` | `true` or `false`, for this visit. `rickFinished` means the part they started came to its end, which can be the 30 to 40 seconds that go with their answer | No |
| `channel` | `mail`, `email`, `id` (Informed Delivery), `ref` (shared by a neighbor) or `direct` | No |
| `variant` | The version of the page that came with the card: `a`, or a name from `versions` in `js/config.js` | No |
| `drop` | The mailing the card belongs to | Yes |
| `visit` | A random number for this visit. It matches the step counts of the same visit, which are in [`docs/measurement.md`](measurement.md) | No |
| `pageVersion` | The version of the page that sent it | No |
| `secondsOnPage` | From arriving to sending | No |
| `consentText` | **The exact consent sentence that was on the screen.** Keep it with the lead. Empty if the page shows none | Yes |
| `offer` | **The offer that was on the screen**, with its time limit. If the page shows prices, both are in it. This is the offer to honor, together with `offerTerms`. After the last day it says `None. The offer had ended.` | No |
| `offerTerms` | The conditions that were on the form, for which window the price is, and the terms of the monthly price. Read them out with the price | After the last day |
| `honorThrough` | The last day to honor the offer, when it is good for a number of days after somebody claims it (`offerDays` in `js/config.js`). The page itself shows no date | When the offer has one last day for everybody |
| `callPromise` | **What the page told them about the call**, by the hour and the time they picked | Yes |
| `suspect` | Reasons this may be a robot: `hidden field`, `too fast`. Empty for nearly everyone | Yes, `[]` |
| `brief` | Three to five plain lines for the caller. The line `Made it theirs` is there only if they picked a grid, and then has the color too. A test has one more, at the top, that says so | No |

Accept fields that are not in this list and store them. New ones may be added, and none of these will change its meaning.

## The answer

| Answer | What the customer sees |
| --- | --- |
| 200 to 299 within 15 seconds | The thank-you screen |
| Anything else, or nothing within 15 seconds | "We couldn't confirm your request went through. Please try again." Their name and number stay in the form |

- **Store first, answer second.** An answer in the 200s has to mean the lead is safe.
- **Do the slow work afterwards**: the CRM, the alert, the spam check.
- **Expect the same person twice.** A slow answer makes people tap again. Two requests with the same `phone` and `visit` are one lead: call once. Take the name, the time to call and the consent from the newest. If `concern` or `featuresTried` is empty there, take it from the older one, because somebody who starts the page over begins from zero with the same `visit`.
- **Expect a corrected number.** The same `visit` with another `phone` is most likely one person who mistyped. Show both to the caller, the newest first.

## Letting the browser in (CORS)

The browser asks first with an `OPTIONS` request. Answer both that one and the `POST` with:

```
Access-Control-Allow-Origin: https://the-address-of-the-page
Access-Control-Allow-Methods: POST
Access-Control-Allow-Headers: Content-Type
```

Use the exact address of the page, without a path. Do not use `*`.

## Spam

The page does two small things: a field people cannot see, and a minimum time before anything is sent. **It never throws a request away**, because phones that fill in forms by themselves can set these off. The receiver decides:

- Limit how many requests one internet address can send, for example 5 in 10 minutes.
- Refuse bodies over 20 KB, and phone numbers that are not 10 digits.
- Put requests with something in `suspect` in a list a person looks at the same day.
- Mark repeated numbers instead of deleting them.

## The alert and the first call

- Send the alert the moment the lead is stored, to whoever sets appointments at that hour: a text message, a Teams message or a CRM task that rings. An email alone is too slow.
- Put `name`, `phone`, `bestTime` and the lines of `brief` in the alert, so nobody has to open another screen before calling.
- If nobody has called after 5 minutes, alert a second person.
- Outside calling hours, queue it for the start of the next calling day. Follow the calling-hours rules that counsel gives you.

## What to store in the CRM

Every field above, and these, which the receiver or the CRM adds:

| Field | Why |
| --- | --- |
| `receivedAt` | When the receiver stored it. The clock starts here, not at `submittedAt`, which comes from the customer's phone |
| `firstCallAt` | **The first call attempt.** Without it nobody can tell whether speed helps |
| `firstReachedAt` | The first time someone answered |
| `appointmentSetAt`, `appointmentKeptAt` | For the results of each mailing |
| `soldAt`, `soldAmount`, `cancelledAt` | The same |

Keep `consentText`, `submittedAt` and `phone` together for as long as counsel says consent has to be proven.

## Privacy

- `visit` connects a named person to the steps they took on the page. The privacy policy has to say so. It is on the list for counsel.
- Do not write names or phone numbers to ordinary server logs.
- Use `https` only.

## Trying it out

1. Set `leadEndpoint` to the test address, with the other four go-live settings filled in, on a copy of the page.
2. Open the link with `?c=TEST` on the end and send a request with your own number.
3. Check that it arrives with `test` as `true`, that it is stored, that the alert came, and how long both took.
4. Switch the receiver off and send again. The page must say it could not confirm the request.

`docs/sample-receiver/receiver.mjs` is a small example that follows this page. **It is for reference only**: it stores nothing safely, alerts nobody, and is not meant for real customers.
