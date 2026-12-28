// SETTINGS FOR THE GIFT PAGE
//
// This is the only file you need to change to alter the wording or go live.
// Change only what is between the quote marks, and keep the comma at the end of each line.
// If your sentence has a double quote mark in it, use a single one ' instead.
//
// THE FORM GOES LIVE BY ITSELF once all four of these are filled in:
//   leadEndpoint, offerTerms, a time limit (offerDays or offerExpires), privacyUrl
// Until then the page says "Preview" at the top and nothing anyone types is sent anywhere.
//
// Any line may start with "TO BE CONFIRMED: ". Such a line shows only in preview, without those words, and it counts
// as empty: a setting that is still to be confirmed can never turn the form on.
//
// The question on the gift tag, its answers and the three promises are in a file of their own, js/copy.js.

export default {

  // Where estimate requests go. A web address supplied by whoever receives the leads.
  // To get them by email first, follow docs/email-receiver/README.md. Never type an email address here: this file is public.
  leadEndpoint: "",

  // Where step counts go (how many people opened the box, earned a key, and so on). docs/measurement.md explains them.
  // The small Google script for leads takes them too: put the same address here. Leave empty for no counting at all.
  eventsEndpoint: "",

  // Thompson Creek's phone number, the way it should be read. Shown under the form as "Or call us".
  phone: "(240) 981-5701",

  // When somebody will call, in one short sentence. Shown under the form and on the thank-you screen.
  // Leave it empty if the callers cannot keep it every time.
  callPromise: "We'll call you within 10 minutes.",

  // WHEN SOMEBODY ANSWERS, in Eastern time on the 24-hour clock. The promise above is made only during these hours.
  // Outside them the page says when they open again (the words are under "call" in js/copy.js).
  // A day that is left out is closed. Put holidays in closed, like this: closed: ["2030-12-25", "2031-01-01"]
  callHours: {
    mon: ["8:00", "19:00"],
    tue: ["8:00", "19:00"],
    wed: ["8:00", "19:00"],
    thu: ["8:00", "19:00"],
    fri: ["8:00", "19:00"],
    sat: ["8:00", "17:00"],
    sun: ["9:00", "17:00"],
    closed: []
  },

  // The full web address of a page where people pick a time themselves. It adds a link under the form. Leave empty for none.
  scheduleUrl: "",

  // The names of the three fields on the form.
  labels: {
    name:  "Your name",
    phone: "Mobile number",
    time:  "Best time to call"
  },

  // The version of this page. It goes along with every request. Raise it with each change that is published.
  pageVersion: "3.2",

  // The conditions of the offer, in one or two short sentences. Aim for 20 words, never over 30.
  offerTerms: "Installation included. Minimum of four windows.",

  // THE GIFT AS A PRICE. The regular price hangs on the window during the game, and the unlock cuts it to the new one.
  // Whole dollars, no $ sign. The words around it are under "price" in js/copy.js.
  // While either price, or any of the words it needs, is empty or still to be confirmed, customers see
  // "Half price per window" instead, without an amount.
  price: {
    regular: "2800",
    yours:   "1400"
  },

  // THE GIFT PRICE BY THE MONTH. The page works out the payment itself, from "yours" above.
  // years: how long the plan runs. apr: the annual percentage rate. windows: the fewest somebody can order.
  // The words are under "monthly" in js/copy.js. To take the monthly price away, change this to financing: null
  financing: { years: 15, apr: 10.99, windows: 4 },

  // THE TIME LIMIT, without a date: for how many days the offer is good after somebody claims it.
  // Their request says the last day to honor it. The words are under "limit" in js/copy.js.
  offerDays: 30,

  // Or one last day for everybody, written year-month-day, like this: 2030-01-31. It then takes the place of offerDays.
  // After that day the offer disappears by itself and the form keeps working.
  offerExpires: "",

  // MAIL DROPS, when mailings end on different days. A card whose link has &d=spring1 in it shows the date beside spring1.
  // One line for each drop, like this:   "spring1": "2030-01-31",
  // A link with no drop, or one that is not listed here, uses offerExpires or offerDays above. Never move a date once cards are printed.
  drops: {
  },

  // A consent sentence directly above the button that sends the form. It may stay empty: then only the link to the privacy
  // policy stands there. If one is used, it must come from Thompson Creek's legal team, word for word.
  consentText: "",

  // Contractor license numbers, as they must appear in advertising.
  licenseLine: "MHIC # 125294",

  // The full web address of Thompson Creek's privacy policy.
  privacyUrl: "https://www.thompsoncreek.com/privacy-policy-for-thompson-creek-window-company/",

  // Opening the box shows as a finished first step beside the three keys.
  // Change to false (no quote marks) to start at zero, for a test.
  headStart: true,

  // HEAR FROM RICK: the company story, told by Rick beside the window.
  // Change enabled to false (no quote marks) to take his button away. Nothing of his film is loaded then.
  // The words under him are in the file named after "captions". They can be corrected there.
  rick: {
    enabled: true,
    label: "Rick Wuest, President",
    buttonText: "Meet Rick, our owner",      // until that is approved, customers see "Hear from Rick"
    clip: "video/rick-story.mp4",
    captions: "video/rick-story.vtt",
    // The part of his story that plays first for each answer: where it begins and ends in the film, minutes:seconds.
    // After it he offers the whole story. An answer that is left out here gets the whole story at once.
    chapters: {
      drafts:  ["1:26.2", "2:04.5"],     // the cold winter day
      noise:   ["0:00.1", "0:30.5"],     // the family
      looks:   ["2:22.0", "2:54.8"],     // what homeowners want, and what lasts
      clean:   ["0:00.1", "0:30.5"],
      old:     ["2:46.0", "3:26.4"],     // built to last
      fogged:  ["2:46.0", "3:26.4"],
      looking: ["0:00.1", "0:30.5"]
    }
  },

  // The film of an installation. Leave empty to take its button away.
  installVideo: "video/installation.mp4",

  // The warranty page. Change to false (no quote marks) to take its button away.
  // Its words are in js/warranty.js.
  warranty: true,

  // MAKE IT YOURS. Once the gift is unlocked, people may try a grid and a color on the window, or skip it.
  // Change to false (no quote marks) to take it away. Its words are under "yours" in js/copy.js.
  yours: true,

  // VERSIONS, for comparing two printings of the card. A link with v=b in it, like ?c=K7M2QX&v=b, shows version b.
  // The link decides, never chance. Any short name in small letters will do. Test ONE thing at a time: fill in one of these
  // four in each version, and leave the rest out. A version that changes nothing counts as version a, the normal page.
  //   line:      the line under the heading. Normal: This one's on us. Tap the box to open your gift.
  //   button:    the first button. Normal: Open your gift
  //   question:  another question on the gift tag, or false (no quote marks) for no question at all
  //   headStart: true or false (no quote marks), the opposite of headStart above
  // The offer is never part of a version. Everyone gets the same one.
  versions: {
    b: { line: "" }
  }
};
