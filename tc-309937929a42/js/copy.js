// THE WORDS: the question and its answers, the offer card, the proof beside each button, and the lines on the form
//
// Every line that starts with "TO BE CONFIRMED: " shows only while the page is in preview.
// When a line is approved, delete "TO BE CONFIRMED: " (keep the quote marks and the comma) and customers see it.
// A line that is not approved shows nothing once the page is live. The page still works without it.
//
// Rules for new lines, checked by tests/words.test.mjs:
//   14 words or fewer, tied to what the homeowner told us. Each line belongs to one move, so it may name it.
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
  headStart: "TO BE CONFIRMED: Three moves unlock your gift.",

  // Read aloud by a screen reader in place of the picture of the opened box.
  boxOpened: "TO BE CONFIRMED: Box opened.",

  // For each answer: the words on its button, the line that says it back on the offer card, then what is said at the window.
  //   opener   the first thing the person who calls could say. It goes along with the request and is never on the page
  //   see      the words beside the trouble shown on the window until it is put right. Only for the answers in js/cures.js
  //   keys     the three moves that are suggested, in order
  //     move     open, tilt, glass, lock, seal, grid or color
  //     promise  comfort, beauty or peace. Each answer uses all three once
  //     ask      why this move matters to them, said before it. Empty: how to do it
  //     line     what it did for them, said when the key is earned
  //   also     what is said when they move another part instead
  //   anytime  the moves whose words are true while the trouble still shows. The others say it as for "Just looking" until
  //            the right part has been moved, so nobody reads "clear again" beside a fogged window
  answers: {
    drafts: {
      label: "TO BE CONFIRMED: Drafts and cold rooms",
      back: "TO BE CONFIRMED: You'd start with the drafts. So would we.",
      opener: "TO BE CONFIRMED: You said drafts come first. Which room is the coldest?",
      see: "TO BE CONFIRMED: Cold air coming in",
      anytime: ["open", "tilt", "glass", "lock", "grid"],
      keys: [
        { move: "seal", promise: "comfort",
          ask:  "TO BE CONFIRMED: Feel that cold air coming in? Shut it out.",
          line: "TO BE CONFIRMED: The gap is gone. Leave the blanket on the couch this January." },
        { move: "lock", promise: "peace",
          ask:  "TO BE CONFIRMED: Now keep January on the other side.",
          line: "TO BE CONFIRMED: Locked tight. And we stand behind this window for 50 years." },
        { move: "color", promise: "beauty",
          ask:  "TO BE CONFIRMED: It's warm in here. This is the side the street sees.",
          line: "TO BE CONFIRMED: A warmer room, and a house that looks cared for from the street." }
      ],
      also: {
        open: "TO BE CONFIRMED: Fresh air when you ask for it, and not before.",
        tilt: "TO BE CONFIRMED: Wash the outside from inside. Nobody has to stand in the cold.",
        glass: "TO BE CONFIRMED: Layers of glass with a space between, all between you and January.",
        grid: "TO BE CONFIRMED: Add a pattern you like. The draft is the part we leave out."
      }
    },
    noise: {
      label: "TO BE CONFIRMED: Noise from outside",
      back: "TO BE CONFIRMED: You'd start with the noise outside. Tell us about it.",
      opener: "TO BE CONFIRMED: You said noise comes first. Which room is the loudest?",
      see: "TO BE CONFIRMED: Noise coming in",
      anytime: ["open", "tilt", "glass", "lock", "grid", "color"],
      keys: [
        { move: "seal", promise: "comfort",
          ask:  "TO BE CONFIRMED: Noise comes in through the gaps. Close this one.",
          line: "TO BE CONFIRMED: That gap is closed. Tell us which room is the loudest." },
        { move: "glass", promise: "peace",
          ask:  "TO BE CONFIRMED: See what stands between you and the street.",
          line: "TO BE CONFIRMED: Two panes with a space between. Ask us what fits your street." },
        { move: "color", promise: "beauty",
          ask:  "TO BE CONFIRMED: This is the side the street sees.",
          line: "TO BE CONFIRMED: Made to order for your house, in a color you picked." }
      ],
      also: {
        open: "TO BE CONFIRMED: Open for the birds, closed for the trucks. You choose.",
        tilt: "TO BE CONFIRMED: Street dust washes off from inside the house.",
        lock: "TO BE CONFIRMED: Both locks closed. This window is covered for 50 years.",
        grid: "TO BE CONFIRMED: Give the street something better to look at."
      }
    },
    looks: {
      label: "TO BE CONFIRMED: How they look",
      back: "TO BE CONFIRMED: You'd start with how they look. So would we.",
      opener: "TO BE CONFIRMED: You said you'd start with how they look. What would you change first?",
      keys: [
        { move: "color", promise: "beauty",
          ask:  "TO BE CONFIRMED: This is the side your neighbors see.",
          line: "TO BE CONFIRMED: Look at that. The color coating is covered for 15 years." },
        { move: "tilt", promise: "comfort",
          ask:  "TO BE CONFIRMED: Now see how you keep it looking new.",
          line: "TO BE CONFIRMED: The outside glass comes to you, so it's easy to keep clean." },
        { move: "lock", promise: "peace",
          ask:  "TO BE CONFIRMED: Look closer: even the locks sit low and neat.",
          line: "TO BE CONFIRMED: Family owned since 1980, and proud of how your house turns out." }
      ],
      also: {
        open: "TO BE CONFIRMED: Good to look at, and good to sit beside with the window open.",
        glass: "TO BE CONFIRMED: Clear glass, so the view looks as good as the window.",
        seal: "TO BE CONFIRMED: Closed, it sits in one clean line.",
        grid: "TO BE CONFIRMED: Colonial, Prairie, French or none. You choose the pattern."
      }
    },
    clean: {
      label: "TO BE CONFIRMED: They're hard to clean",
      back: "TO BE CONFIRMED: You'd start with easier cleaning. So would we.",
      opener: "TO BE CONFIRMED: You said they're hard to clean. Which ones are the worst?",
      see: "TO BE CONFIRMED: Dirt on the outside",
      anytime: ["open", "glass", "grid"],
      keys: [
        { move: "tilt", promise: "comfort",
          ask:  "TO BE CONFIRMED: All that dirt on the outside? Bring it to you.",
          line: "TO BE CONFIRMED: Both sides done from inside the house, with both feet on the floor." },
        { move: "lock", promise: "peace",
          ask:  "TO BE CONFIRMED: Clean. Now close it up again.",
          line: "TO BE CONFIRMED: Clean and locked. This window is covered for 50 years." },
        { move: "color", promise: "beauty",
          ask:  "TO BE CONFIRMED: And a clean start for the outside.",
          line: "TO BE CONFIRMED: Clear glass and a fresh color, with no ladder to keep them that way." }
      ],
      also: {
        open: "TO BE CONFIRMED: Slide it up and let the room air out while you wipe.",
        glass: "TO BE CONFIRMED: There's nothing to clean between the panes. That space is closed.",
        seal: "TO BE CONFIRMED: Closed on its soft seal, with a clear view out.",
        grid: "TO BE CONFIRMED: This grid sits between the panes, so you never clean around it."
      }
    },
    old: {
      label: "TO BE CONFIRMED: They're old or hard to open",
      back: "TO BE CONFIRMED: You'd start with the old, stuck ones. So would we.",
      opener: "TO BE CONFIRMED: You said they give you trouble. Which one sticks or stays shut?",
      keys: [
        { move: "open", promise: "comfort",
          ask:  "TO BE CONFIRMED: Do yours stick? Feel how this one moves.",
          line: "TO BE CONFIRMED: No more wrestling with it. Fresh air whenever you want it." },
        { move: "lock", promise: "peace",
          ask:  "TO BE CONFIRMED: Now try locks that turn when you ask.",
          line: "TO BE CONFIRMED: In most cases, our own crew replaces every double-hung window in one day." },
        { move: "color", promise: "beauty",
          ask:  "TO BE CONFIRMED: A fresh start for the outside, too.",
          line: "TO BE CONFIRMED: A window in the color you chose, made to order in our own factory." }
      ],
      also: {
        tilt: "TO BE CONFIRMED: It tips in for washing, so there's no leaning out.",
        glass: "TO BE CONFIRMED: New glass, made in layers, in place of what you have now.",
        seal: "TO BE CONFIRMED: It closes all the way, without a fight.",
        grid: "TO BE CONFIRMED: Keep the look your house has always had, or change it."
      }
    },
    fogged: {
      label: "TO BE CONFIRMED: Fogged or damaged glass",
      back: "TO BE CONFIRMED: You'd start with the fogged glass. So would we.",
      opener: "TO BE CONFIRMED: You said some glass is fogged or damaged. How many windows is it?",
      see: "TO BE CONFIRMED: Fog between the panes",
      anytime: ["open"],
      keys: [
        { move: "glass", promise: "peace",
          ask:  "TO BE CONFIRMED: That fog is between the panes, where you can't wipe it.",
          line: "TO BE CONFIRMED: Clear again. If this window fogs between the panes, it's covered for 50 years." },
        { move: "seal", promise: "comfort",
          ask:  "TO BE CONFIRMED: You can see out again. Now close it up.",
          line: "TO BE CONFIRMED: A clear view, and a room that holds its warmth." },
        { move: "color", promise: "beauty",
          ask:  "TO BE CONFIRMED: Clear glass deserves a good frame.",
          line: "TO BE CONFIRMED: A view worth looking at, in a frame color you picked." }
      ],
      also: {
        open: "TO BE CONFIRMED: Open it for the fresh air now, not just to see out.",
        tilt: "TO BE CONFIRMED: Both sides are easy to reach, so the only fog is your breath.",
        lock: "TO BE CONFIRMED: Locked, clear and covered: this window, for 50 years.",
        grid: "TO BE CONFIRMED: A pattern if you like one, with clear glass behind it."
      }
    },
    // the quiet choice under the six. Its order is also used if the question is not shown
    looking: {
      label: "TO BE CONFIRMED: Just looking",
      back: "TO BE CONFIRMED: Just looking is fine. It's still yours.",
      opener: "TO BE CONFIRMED: You had a look at our window. Is there one at home that bothers you?",
      keys: [
        { move: "open", promise: "comfort",
          ask:  "TO BE CONFIRMED: Take your time. See how it feels.",
          line: "TO BE CONFIRMED: Fresh air when you want it, and a cozy room when you don't." },
        { move: "color", promise: "beauty",
          ask:  "TO BE CONFIRMED: Step outside for a moment.",
          line: "TO BE CONFIRMED: Six colors to choose from, or we match one you already have." },
        { move: "lock", promise: "peace",
          ask:  "TO BE CONFIRMED: Now see how it closes up.",
          line: "TO BE CONFIRMED: Our own installers, family owned since 1980, and this window covered 50 years." }
      ],
      also: {
        tilt: "TO BE CONFIRMED: It tips in, so you wash the outside from inside.",
        glass: "TO BE CONFIRMED: Layers of glass with a space between, to help hold your room's warmth.",
        seal: "TO BE CONFIRMED: It closes onto a soft seal that helps keep the cold out.",
        grid: "TO BE CONFIRMED: Made to order in our own factory, to suit your house."
      }
    }
  },

  // THE COLORS OF THE OUTSIDE. The names are Thompson Creek's. The shades after them are matched by eye for a screen.
  color: {
    note: "TO BE CONFIRMED: Colors are approximate. We can match yours, too.",
    list: [
      { id: "white",  name: "TO BE CONFIRMED: White",  shade: "#f2f1ed" },
      { id: "cream",  name: "TO BE CONFIRMED: Cream",  shade: "#e8dcc0" },
      { id: "wicker", name: "TO BE CONFIRMED: Wicker", shade: "#c9b48c" },
      { id: "brown",  name: "TO BE CONFIRMED: Brown",  shade: "#574437" },
      { id: "bronze", name: "TO BE CONFIRMED: Bronze", shade: "#4a453e" },
      { id: "black",  name: "TO BE CONFIRMED: Black",  shade: "#2b2825" }
    ],
    // the wall around it, to see a color against a house like theirs
    house: "TO BE CONFIRMED: Change the house",
    houseTag: "TO BE CONFIRMED: House",
    houses: { gray: "TO BE CONFIRMED: Gray siding", brick: "TO BE CONFIRMED: Red brick", white: "TO BE CONFIRMED: White siding", tan: "TO BE CONFIRMED: Tan siding" }
  },

  // MAKE IT YOURS, under the price once the gift is unlocked. "yours: false" in js/config.js takes it away.
  // It shows on a live page once title, skip, done and the two names for the grid are approved, with at least one pattern and one style.
  // The colors, and the words that they are approximate and can be matched, are the ones above.
  // says: what is different about a style, in one short line. lead: the name the caller reads, if it is longer than the one on the button
  yours: {
    title:    "TO BE CONFIRMED: Make it yours",
    text:     "TO BE CONFIRMED: Try a grid and a color.",
    skip:     "TO BE CONFIRMED: Skip this",
    done:     "TO BE CONFIRMED: Done",
    pattern:  "TO BE CONFIRMED: Grid pattern",
    style:    "TO BE CONFIRMED: Grid style",
    patterns: [
      { id: "colonial", name: "TO BE CONFIRMED: Colonial" },
      { id: "prairie",  name: "TO BE CONFIRMED: Prairie" },
      { id: "french",   name: "TO BE CONFIRMED: French" },
      { id: "none",     name: "TO BE CONFIRMED: No grid" }
    ],
    styles: [
      { id: "flat",      name: "TO BE CONFIRMED: Flat",      says: "TO BE CONFIRMED: Flat bars between the panes" },
      { id: "contoured", name: "TO BE CONFIRMED: Contoured", says: "TO BE CONFIRMED: Shaped bars between the panes" },
      { id: "sdl",       name: "TO BE CONFIRMED: SDL",       says: "TO BE CONFIRMED: Simulated divided lite: bars on the glass", lead: "TO BE CONFIRMED: SDL (simulated divided lite)" }
    ],
    other:    "TO BE CONFIRMED: These pictures don't show the grid you picked."      // on phones without 3D, beside the pictures of the moving parts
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
    start:   "TO BE CONFIRMED: Three moves unlock your gift price."      // with the first move, in place of headStart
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
    heading: "TO BE CONFIRMED: Where should we call you?",      // over the fields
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

  // THE GREEN BUTTON AFTER EACH KEY: what comes next, for each part of the window, and the way to the gift after the third.
  // A part without a line, or with one that is still to be confirmed on a live page, keeps its green tile alone.
  onward: {
    open:   "TO BE CONFIRMED: Next: slide it open",
    tilt:   "TO BE CONFIRMED: Next: tilt it in",
    lock:   "TO BE CONFIRMED: Next: try the locks",
    glass:  "TO BE CONFIRMED: Next: look inside the glass",
    seal:   "TO BE CONFIRMED: Next: close the seal",
    grid:   "TO BE CONFIRMED: Next: change the grid",
    color:  "TO BE CONFIRMED: Next: pick a color",
    unlock: "TO BE CONFIRMED: Unlock my gift"
  },

  // PASS IT ON: on the thank-you screen, and under the window once the gift is unlocked. The neighbor opens a box of their own,
  // with the same offer. Nobody gets anything for sending it. `message` goes out in the sender's name, so keep it true for them.
  neighbor: {
    title:   "TO BE CONFIRMED: Know a neighbor with old windows?",
    text:    "TO BE CONFIRMED: Send them a gift box of their own, with the same offer inside.",
    button:  "TO BE CONFIRMED: Send this gift to a neighbor",
    note:    "TO BE CONFIRMED: The link doesn't say who sent it.",
    subject: "TO BE CONFIRMED: A gift for your home",      // the subject, if they send it as an email
    message: "TO BE CONFIRMED: I opened this gift from Thompson Creek Window Company and thought of you. Here's one for your home.",
    copied:  "TO BE CONFIRMED: Copied. Paste it into a message.",      // on a computer or in an app that has no list of ways to send
    byHand:  "TO BE CONFIRMED: Copy this link and send it:"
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
