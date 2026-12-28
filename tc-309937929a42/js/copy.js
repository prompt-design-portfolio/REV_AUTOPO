// THE WORDS THAT CHANGE WITH THE HOMEOWNER'S ANSWER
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

  // For each answer: the words on its button, then its three keys in order.
  //   move     the part of the window that is suggested: open, tilt, lock, glass, seal or grid
  //   promise  comfort, beauty or peace. Each answer uses all three once
  //   line     what is said when the key is earned. It is said whichever part they move, so it must not name one
  answers: {
    drafts: {
      label: "TO BE CONFIRMED: Drafts and cold rooms",
      keys: [
        { move: "seal", promise: "comfort", line: "TO BE CONFIRMED: Sit by the window in January and leave the blanket on the couch." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: We make it, install it, and stand behind this window for 50 years." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Warmer rooms, and a house that looks cared for from the street." }
      ]
    },
    noise: {
      label: "TO BE CONFIRMED: Noise from outside",
      keys: [
        { move: "glass", promise: "comfort", line: "TO BE CONFIRMED: Show us your noisiest room, and we'll start there." },
        { move: "seal",  promise: "peace",   line: "TO BE CONFIRMED: Our own crew does the work, so one company answers to you." },
        { move: "grid",  promise: "beauty",  line: "TO BE CONFIRMED: Made to order for your home, so it looks like it belongs there." }
      ]
    },
    looks: {
      label: "TO BE CONFIRMED: How they look",
      keys: [
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Made to order for your house, so it looks like it was always there." },
        { move: "open", promise: "comfort", line: "TO BE CONFIRMED: A window you'll want to sit beside, in any season." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: Family owned since 1980, and still proud of how your house turns out." }
      ]
    },
    clean: {
      label: "TO BE CONFIRMED: They're hard to clean",
      keys: [
        { move: "tilt", promise: "comfort", line: "TO BE CONFIRMED: Window washing from inside the house, with both feet on the floor." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Clear views, and a house that looks well kept from the street." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: Less work for you, and this window is covered for 50 years." }
      ]
    },
    old: {
      label: "TO BE CONFIRMED: They're old or hard to open",
      keys: [
        { move: "open", promise: "comfort", line: "TO BE CONFIRMED: Fresh air whenever you want it, and no more wrestling with the window." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: In most cases, our own crew can replace every double-hung window in one day." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: New windows that suit your house, made to order in our own factory." }
      ]
    },
    fogged: {
      label: "TO BE CONFIRMED: Fogged or damaged glass",
      keys: [
        { move: "glass", promise: "peace",   line: "TO BE CONFIRMED: If this window ever fogs between the panes, it's covered for 50 years." },
        { move: "seal",  promise: "comfort", line: "TO BE CONFIRMED: A clear view again, and a room that holds its warmth." },
        { move: "grid",  promise: "beauty",  line: "TO BE CONFIRMED: Made to order in our own factory, so it suits your house." }
      ]
    },
    // the quiet choice under the six. Its order is also used if the question is not shown
    looking: {
      label: "TO BE CONFIRMED: Just looking",
      keys: [
        { move: "open", promise: "comfort", line: "TO BE CONFIRMED: Cozier in winter, cooler in summer, and less energy to get there." },
        { move: "grid", promise: "beauty",  line: "TO BE CONFIRMED: Made to order in our own factory, to suit your house." },
        { move: "lock", promise: "peace",   line: "TO BE CONFIRMED: Our own installers, family owned since 1980, and this window covered 50 years." }
      ]
    }
  }
};
