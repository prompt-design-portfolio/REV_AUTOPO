// SETTINGS FOR THE GIFT PAGE
//
// This is the only file you need to change to alter the wording or go live.
// Change only what is between the quote marks, and keep the comma at the end of each line.
// If your sentence has a double quote mark in it, use a single one ' instead.
//
// THE FORM GOES LIVE BY ITSELF once all five of these are filled in:
//   leadEndpoint, consentText, offerTerms, offerExpires, privacyUrl
// Until then the page says "Preview" at the top and nothing anyone types is sent anywhere.
//
// Any line may start with "TO BE CONFIRMED: ". Such a line shows only in preview, without those words, and it counts
// as empty: a setting that is still to be confirmed can never turn the form on.
//
// The question on the gift tag, its answers and the three promises are in js/copy.js.
import copy from './copy.js';

export default {
  copy,

  // Where estimate requests go. A web address supplied by whoever receives the leads.
  leadEndpoint: "",

  // Where step counts go (how many people opened the box, earned a key, and so on).
  // Leave empty for no counting at all.
  eventsEndpoint: "",

  // Thompson Creek's phone number, the way it should be read. Shown under the form as "Or call us".
  phone: "",

  // The conditions of the offer, in one or two short sentences. Aim for 20 words, never over 30.
  offerTerms: "",

  // The last day of the offer, written year-month-day, like this: 2030-01-31
  // After that day the offer disappears by itself and the form keeps working.
  offerExpires: "",

  // The sentence directly above the button that sends the form.
  // It must come from Thompson Creek's legal team, word for word.
  consentText: "",

  // Contractor license numbers, as they must appear in advertising.
  licenseLine: "",

  // The full web address of Thompson Creek's privacy policy.
  privacyUrl: "",

  // Opening the box shows as a finished first step beside the three keys.
  // Change to false (no quote marks) to start at zero, for a test.
  headStart: true,

  // HEAR FROM RICK: the company story, told by Rick beside the window.
  // Change enabled to false (no quote marks) to take his button away. Nothing of his film is loaded then.
  // The words under him are in the file named after "captions". They can be corrected there.
  rick: {
    enabled: true,
    label: "Rick Wuest, President",
    buttonText: "Hear from Rick",
    clip: "video/rick-story.mp4",
    captions: "video/rick-story.vtt"
  },

  // The film of an installation. Leave empty to take its button away.
  installVideo: "video/installation.mp4",

  // The warranty page. Change to false (no quote marks) to take its button away.
  // Its words are in js/warranty.js.
  warranty: true,

  // VERSION B, for comparing two printings of the postcard.
  // A card whose link ends in ?v=b shows the words below instead of the normal ones.
  // Anything left empty shows the normal (version A) words.
  variantB: {
    line: "",     // the line under the heading. Normal: This one's on us. Tap the box to open your gift.
    button: ""    // the first button. Normal: Open your gift
  }
};
