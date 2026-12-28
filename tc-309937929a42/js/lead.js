// The request for an estimate: everything that is sent, and a short brief for the person who calls.
// Kept apart from the form, and free of the page, so it can be read and tested on its own.
const NAMES = { open: 'Open', tilt: 'Tilt', lock: 'Lock', glass: 'Glass', seal: 'Seal', grid: 'Grid', color: 'Color' };
const CAME = { mail: 'Postcard', email: 'Email', id: 'Informed Delivery email', ref: 'A neighbor shared it', direct: 'Opened the link directly' };
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);

// grid: { pattern, style, none }, the names of what they picked in Make it yours. Its line has the color too, so that is not said twice
// Lines a caller reads in ten seconds. Only what this person did or said. Nothing is guessed about them.
export function brief({ concernLabel, tried, color, grid, rick, whole, film, warranty, bestTime, channel, drop, code, offer, terms, opener, unsure, honor, test }) {
  const looked = [rick && (whole ? "Rick's whole story" : "Rick's story"), film && 'the installation film', warranty && 'the warranty'].filter(Boolean);
  const asked = concernLabel && !unsure;
  return [
    test && 'THIS IS A TEST. Nobody needs a call.',
    `${asked ? `Would fix first: ${lower(concernLabel)}.` : unsure ? 'Just looking, in their own words.' : 'Did not say what they would fix first.'} ${tried.length ? `Tried on the window: ${tried.map(f => NAMES[f] || f).join(', ')}.` : 'Went straight to the form.'}${color && !grid ? ` Liked the outside in ${color}.` : ''}${looked.length ? ` Looked at ${looked.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : ''}`,
    grid && `Made it theirs: ${grid.none ? lower(grid.pattern) : `${grid.pattern} grid, ${grid.style} style`}${color ? `, ${color} outside` : ''}.`,
    `Call: ${bestTime ? bestTime.toLowerCase() : 'no preferred time'}. From: ${CAME[channel] || channel}${drop ? `, mailing ${drop}` : ''}${code ? `, card ${code}` : ''}.`,      // what they were told about the call goes in callPromise, and the email says it once
    `Offer: ${[offer, terms, honor && `Honor it through ${inWords(honor)}.`].filter(Boolean).join(' ')}`,
    opener && `Open with: "${opener}"`
  ].filter(Boolean);
}

// the last day to honor an offer that is good for some days after it is claimed: counted in Maryland, where the day may not be the phone's
function lastDay(now, days) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now).map(x => [x.type, +x.value]));
  return new Date(Date.UTC(p.year, p.month - 1, p.day + days)).toISOString().slice(0, 10);
}
const inWords = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });

// typed: what is in the form. seen: what happened on this visit. link: what the address carried. shown: what the page said
export function lead({ typed, seen, link, shown, now = new Date() }) {
  const honor = shown.days ? lastDay(now, shown.days) : '';
  return {
    name: typed.name, phone: typed.phone, bestTime: typed.bestTime, code: link.code, test: link.test === true, submittedAt: now.toISOString(),
    concern: seen.concern, featuresTried: seen.tried, color: seen.color || '', gridPattern: seen.grid ? seen.grid.pattern : '', gridStyle: seen.grid ? seen.grid.style : '', promisesSeen: seen.promises,
    rickPlayed: seen.rick, rickFinished: seen.rickEnd, installOpened: seen.film, warrantyOpened: seen.warranty,
    channel: link.channel, variant: link.variant, drop: link.drop, visit: seen.visit,
    pageVersion: shown.version, secondsOnPage: seen.seconds, consentText: shown.consent,
    offer: shown.offer, offerTerms: [shown.terms, shown.month].filter(Boolean).join(' '), honorThrough: honor, callPromise: shown.promise || '', suspect: typed.suspect,
    brief: brief({ concernLabel: seen.concernLabel, unsure: seen.concern === 'looking', tried: seen.tried, color: seen.color, grid: seen.grid, rick: seen.rick, whole: seen.whole, film: seen.film, warranty: seen.warranty, bestTime: typed.bestTime, channel: link.channel, drop: link.drop, code: link.code, offer: shown.offer, terms: shown.terms, opener: shown.opener, promise: shown.promise, honor, test: link.test })
  };
}
