// THE WORDS: the question and its answers, the offer card, the proof beside each button, and the lines on the form
//
// Every line that starts with "TO BE CONFIRMED: " shows only while the page is in preview.
// When a line is approved, delete "TO BE CONFIRMED: " (keep the quote marks and the comma) and customers see it.
// A line that is not approved shows nothing once the page is live. The page still works without it.
//
// Rules for new lines, checked by tests/words.test.mjs:
//   14 words or fewer. What the homeowner feels, not the name of a part or a movement: people may move any part.
//   No savings figure, no tax credit, no hurry, nothing won by chance.
//   "50 years" is true of the 7900 double-hung on this page, so say "this window" beside it.
//   Nothing about less noise: Thompson Creek has not supplied a line that says so.

export default {

  // Asked on the gift tag, once, after the box has opened.
  // Customers are asked only when this line and at least two of the answers are approved,
  // not counting "Just looking".
  question: "TO BE CONFIRMED: What would you fix first about your windows?",

  // The three promises. Each key earns one of them.
  promises: {
    comfort: "TO BE CONFIRMED: Comfort",
    beauty:  "TO BE CONFIRMED: Beauty",
    peace:   "TO BE CONFIRMED: Peace of mind"
  },

  // Said with the first move, because opening the box already counts as a step.
  headStart: "TO BE CONFIRMED: Your box is open. Three moves unlock your gift.",

  // Read aloud by a screen reader in place of the picture of the opened box.
  boxOpened: "TO BE CONFIRMED: Box opened.",

  // For each answer: the words on its button, the line that says it back on the offer card, then its three keys in order.
  //   move     the part of the window that is suggested: open, tilt, lock, glass, seal or grid
  //   promise  comfort, beauty or peace. Each answer uses all three once
  //   opener   the first thing the person who calls could say. It goes along with the request and is never on the page
  //   line     what is said when the key is earned. It is said whichever part they move, so it must not name one
  answers: {
    drafts: {
      label: "TO BE CONFIRMED: Drafts and cold rooms",
      back: "TO BE CONFIRMED: You'd start with the drafts. So would we.",
      opener: "TO BE CONFIRMED: You said drafts come first. Which room is the coldest?",
      keys: [
        { move: "seal", promise: "comfort", line: "TO BE CONFIRMED: Sit by the window in January and leave the blanket on the couch." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: We make it, install it, and stand behind this window for 50 years." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Warmer rooms, and a house that looks cared for from the street." }
      ]
    },
    noise: {
      label: "TO BE CONFIRMED: Noise from outside",
      back: "TO BE CONFIRMED: You'd start with the noise outside. Tell us about it.",
      opener: "TO BE CONFIRMED: You said noise comes first. Which room is the loudest?",
      keys: [
        { move: "glass", promise: "comfort", line: "TO BE CONFIRMED: Show us your noisiest room, and we'll start there." },
        { move: "seal",  promise: "peace",   line: "TO BE CONFIRMED: Our own crew does the work, so one company answers to you." },
        { move: "grid",  promise: "beauty",  line: "TO BE CONFIRMED: Made to order for your home, so it looks like it belongs there." }
      ]
    },
    looks: {
      label: "TO BE CONFIRMED: How they look",
      back: "TO BE CONFIRMED: You'd start with how they look. So would we.",
      opener: "TO BE CONFIRMED: You said you'd start with how they look. What would you change first?",
      keys: [
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Made to order for your house, so it looks like it was always there." },
        { move: "open", promise: "comfort", line: "TO BE CONFIRMED: A window you'll want to sit beside, in any season." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: Family owned since 1980, and still proud of how your house turns out." }
      ]
    },
    clean: {
      label: "TO BE CONFIRMED: They're hard to clean",
      back: "TO BE CONFIRMED: You'd start with easier cleaning. So would we.",
      opener: "TO BE CONFIRMED: You said they're hard to clean. Which ones are the worst?",
      keys: [
        { move: "tilt", promise: "comfort", line: "TO BE CONFIRMED: Window washing from inside the house, with both feet on the floor." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Clear views, and a house that looks well kept from the street." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: Less work for you, and this window is covered for 50 years." }
      ]
    },
    old: {
      label: "TO BE CONFIRMED: They're old or hard to open",
      back: "TO BE CONFIRMED: You'd start with the old, stuck ones. So would we.",
      opener: "TO BE CONFIRMED: You said they give you trouble. Which one sticks or stays shut?",
      keys: [
        { move: "open", promise: "comfort", line: "TO BE CONFIRMED: Fresh air whenever you want it, and no more wrestling with the window." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: In most cases, our own crew can replace every double-hung window in one day." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: New windows that suit your house, made to order in our own factory." }
      ]
    },
    fogged: {
      label: "TO BE CONFIRMED: Fogged or damaged glass",
      back: "TO BE CONFIRMED: You'd start with the fogged glass. So would we.",
      opener: "TO BE CONFIRMED: You said some glass is fogged or damaged. How many windows is it?",
      keys: [
        { move: "glass", promise: "peace",   line: "TO BE CONFIRMED: If this window ever fogs between the panes, it's covered for 50 years." },
        { move: "seal",  promise: "comfort", line: "TO BE CONFIRMED: A clear view again, and a room that holds its warmth." },
        { move: "grid",  promise: "beauty",  line: "TO BE CONFIRMED: Made to order in our own factory, so it suits your house." }
      ]
    },
    // the quiet choice under the six. Its order is also used if the question is not shown
    looking: {
      label: "TO BE CONFIRMED: Just looking",
      back: "TO BE CONFIRMED: Just looking is fine. It's still yours.",
      opener: "TO BE CONFIRMED: You had a look at our window. Is there one at home that bothers you?",
      keys: [
        { move: "open", promise: "comfort", line: "TO BE CONFIRMED: Cozier in winter, cooler in summer, and less energy to get there." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Made to order in our own factory, to suit your house." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: Our own installers, family owned since 1980, and this window covered 50 years." }
      ]
    }
  },

  // ON THE OFFER CARD, under the offer. Customers see the first line only if the second is approved too,
  // because 50 years is true of one window and not of everything Thompson Creek sells.
  card: {
    once:     "TO BE CONFIRMED: Do it once. Covered for 50 years.",
    onceNote: "TO BE CONFIRMED: 50-year coverage is for our 7900 double-hung window. Color coating, 15 years."
  },

  // THE GIFT AS A PRICE. The two amounts are in js/config.js. {save} is worked out from them.
  // Customers see a price only when all of these but the last two are approved.
  price: {
    regular: "Regular price",
    yours:   "Gift price",
    each:    "a window",
    note:    "Price for our 7900 double-hung window.",
    save:    "TO BE CONFIRMED: You save {save}",
    start:   "TO BE CONFIRMED: Your box is open. Three moves bring this price down."      // with the first move, in place of headStart
  },

  // THE GIFT PRICE BY THE MONTH, right under it on the card. The page fills in what is between { and }.
  // {pay} is one window a month and {all} the smallest order a month. The rest comes from "financing" in js/config.js.
  // Customers see it only when all three are approved: a monthly price needs its rate and its payments beside it.
  monthly: {
    each: "or {pay} a month",
    plan: "TO BE CONFIRMED: {years} years at {apr}% APR. No prepayment penalty.",
    note: "TO BE CONFIRMED: {pay} a month is for one window: {payments} payments, nothing down, with approved credit. {windows} windows are {all} a month."
  },

  // THE TIME LIMIT, from offerDays in js/config.js. "line" stands with the terms, and "claimed" on the thank-you screen.
  limit: {
    line:    "TO BE CONFIRMED: Good for {days} days after you claim it.",
    claimed: "TO BE CONFIRMED: Your offer is good for {days} days from today."
  },

  // WHEN WE CALL, in place of callPromise in js/config.js: outside calling hours, and for somebody who picked a time.
  // The page fills in {when}, like "tomorrow after 8 AM", and {time}: morning, afternoon or evening.
  call: {
    later:  "TO BE CONFIRMED: We'll call you {when}.",
    picked: "TO BE CONFIRMED: We'll call you in the {time}."
  },

  // PROOF, beside every button that claims the offer, and on the form. Anything left empty shows nothing.
  // Where each fact comes from is in docs/content-sources.md.
  proof: {
    reviews: "TO BE CONFIRMED: Over 71,000+ 5-Star Reviews",
    rating:  "",      // the average, like "4.8". Only with the name of the site it comes from
    site:    "",      // that site, like "Google"
    points: [
      "TO BE CONFIRMED: Family owned since 1980",
      "TO BE CONFIRMED: Made in our own factory",
      "TO BE CONFIRMED: Our own installers"
    ],
    // Up to three reviews, copied word for word. … marks a place where something is left out, never something that would
    // change what the customer meant. A review shows only if text, name and source are all filled in.
    //   stars   how many that customer gave, 1 to 5
    //   about   the answer it fits best (drafts, noise, looks, clean, old or fogged). It then comes first for that answer
    //   photo   the customer's own photo. Take off "TO BE CONFIRMED: " once that customer said yes to it. sees: what is on it
    quotes: [
      { text: "The crew that installed our windows and doors did an exceptional job. … When they left, it was like they were never there. They didn’t leave behind any speck of dust or debris. The windows and doors are amazing to look at and so beautiful.",
        name: "Craig P.", town: "", source: "Google", stars: 5, about: "looks", photo: "TO BE CONFIRMED: img/reviews/craig.webp", sees: "New dark windows on a cream house with gray shutters" },
      { text: "We are very happy with our new windows from Thompson Creek. I like the fact that they are locally made …",
        name: "Bill E.", town: "", source: "Google", stars: 5, about: "old", photo: "TO BE CONFIRMED: img/reviews/bill.webp", sees: "A row of white windows above blooming azaleas" },
      { text: "The doors and windows are very expensive but the quality is beyond reproach. … The windows they replaced weren’t “cheap” they were sold at “mid-range” 25 years ago and you could hear everything outside down to crickets! The install team was led by Mario and they were amazing.",
        name: "Kristen B.", town: "", source: "Google", stars: 5, about: "noise", photo: "TO BE CONFIRMED: img/reviews/kristen.webp", sees: "Two white double-hung windows on a gray house" }
    ]
  },

  // ON THE FORM
  trust: {
    lines: [
      "TO BE CONFIRMED: No payment requested",
      "TO BE CONFIRMED: No obligation"
    ],
    address: "TO BE CONFIRMED: 4200 Parliament Place, Suite 600, Lanham, MD 20706"
  },

  // UNDER THE FORM AND ON THE THANK-YOU SCREEN. The steps show only when there is a heading for them. Empty steps are left out.
  next: {
    title: "TO BE CONFIRMED: What happens next",
    steps: [
      "TO BE CONFIRMED: We call you to set a time that suits you.",
      "TO BE CONFIRMED: We visit, measure your windows and answer your questions.",
      "TO BE CONFIRMED: You get your price in writing, with no obligation."
    ],
    schedule: "TO BE CONFIRMED: Pick a time instead",      // the link to scheduleUrl in js/config.js
    more:     "TO BE CONFIRMED: While you wait"            // over the three cards on the thank-you screen
  },

  // THE GIFT CODE, for somebody who typed the address instead of scanning the card. Shows only when the link has no code in it.
  code: {
    ask:   "TO BE CONFIRMED: Have a gift code?",
    label: "TO BE CONFIRMED: The gift code on your card",
    use:   "TO BE CONFIRMED: Use this code",
    added: "TO BE CONFIRMED: Gift code added"
  },

  // RICK, THE FILM AND THE WARRANTY
  people: {
    meet:  "TO BE CONFIRMED: Meet us",                   // the button at the top of a phone, during the game. It opens all three
    back:  "TO BE CONFIRMED: Back to the window",
    whole: "TO BE CONFIRMED: Hear the whole story"       // after the part of Rick's story that fits the answer
  },

  // The plain summary at the top of the warranty page. The terms under it are in js/warranty.js and keep their exact words.
  warranty: {
    head: "TO BE CONFIRMED: The window and our installation, covered for 50 years",
    text: "TO BE CONFIRMED: If the glass fogs, the frame cracks, a moving part fails, a screen gives out or a pane gets broken by accident, this window is covered. So is the work our installers did. Color coating is covered for 15 years."
  }
};
