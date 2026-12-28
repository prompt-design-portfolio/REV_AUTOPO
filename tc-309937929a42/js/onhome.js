// See it on a home: a button at the lower edge of the picture, for as long as the colors are out. It shows the window on a whole
// house. There it changes the house, and a quieter one leads back to the window. The words are in js/copy.js, under color.
import { homeWords, houseWords, houses } from './message.js';

const GAP = 8, EDGE = 8, LOW = 114, NARROW = 90, SMALLER = ['plain', 'snug', 'close', 'arrow'], HOUSE = '<i><svg viewBox="0 0 28 28" aria-hidden="true"><use href="#i-house"/></svg></i>', BACK = '<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 5.500 4.500 12 11 18.500"/></svg></i>';

export function createHome({ after, back, onSee, onBack, onChange }) {
  if (!homeWords || !houses.length) return null;      // not approved: no button, and the colors work without it
  const box = document.createElement('div'), bar = document.createElement('div'), make = (name, art) => { const b = document.createElement('button'); b.type = 'button'; b.className = name; b.innerHTML = art + '<span></span>'; return b; }, main = make('h-main', HOUSE), quiet = make('h-back', BACK);
  box.id = 'home'; box.hidden = true; quiet.lastChild.textContent = back; bar.className = 'h-bar'; bar.append(quiet, main); box.append(bar); after.after(box);
  const one = () => main.offsetHeight + (out ? 8 : 0);      // the height of one row
  let shared = null;      // whether picture and buttons stand side by side. A pick changes the panel by a line: that alone does not move the button
  let out = false, shown = false, broken = false;
  function write() { main.lastChild.textContent = out ? houseWords : homeWords; main.hidden = out && !houseWords; quiet.hidden = !out; box.classList.toggle('out', out); }
  main.addEventListener('click', () => (out ? onChange() : onSee())); quiet.addEventListener('click', () => { onBack(); main.focus({ preventScroll: true }); });
  write();
  return {
    // how much height is needed above the panel for the button and the window, and above the keys for the button and the price tag
    room(tag) { return shown ? [one() + GAP * 2 + 84, tag ? tag + one() + GAP * 2 + 4 : 0] : [0, 0]; },
    show(yes) { if (!yes) broken = false; shown = yes && !broken; box.hidden = !shown; if (!yes) box.classList.remove('lit'); },
    // the house did not come: no button until the colors are taken up again. Says whether the finger or the keyboard was on it
    gone() { const on = box.contains(document.activeElement); broken = true; box.hidden = true; return on; },
    // they have picked something: now is the time to look at it on a home. One soft ring of light, once
    light() { if (!out) box.classList.add('lit'); },
    set out(yes) { if (out !== yes) { out = yes; if (yes) box.classList.remove('lit'); write(); } },
    // One place for both: in the middle under the window or the house, just above the keys, on one line. It never moves to a corner.
    // When it is too wide, its letters keep their usual size, then it closes up, and on the smallest phones the way back is only an arrow.
    // Where that would leave the window next to no height, the screen is shared: the picture on the left, and on the right the price tag
    // with the button under it, or both buttons one above the other. Returns what is left of the free space for the window or the house
    lay(space) {
      if (!shown || !box.offsetParent) return space; const { tag } = space, left = space.left + EDGE, end = innerWidth - space.right - EDGE, floor = innerHeight - space.bottom; let right = end;
      const put = (x, y, wide) => Object.assign(box.style, { left: Math.round(x) + 'px', top: Math.round(y) + 'px', width: Math.round(wide) + 'px' });
      const row = () => { box.classList.remove(...SMALLER, 'side'); for (const smaller of SMALLER) { if (bar.offsetWidth <= right - left) break; box.classList.add(smaller); } }; row();
      const rest = floor - one() - GAP * 1.5 - space.top; shared = rest < LOW + (shared ? 24 : shared === false ? -12 : 0)
      if (shared) {
        box.classList.remove(...SMALLER); box.classList.add('side', 'plain', 'snug'); const wide = bar.offsetWidth, tall = bar.offsetHeight, over = Math.max(space.top, tag && tag.width ? tag.bottom + 4 : 0), free = floor - over - tall;
        if (free >= 0 && end - left - wide > NARROW) { put(end - wide, over + free / 2, wide); return { ...space, right: space.right + EDGE + wide + GAP / 2 }; }
        row();
      }
      const wide = bar.offsetWidth, tall = bar.offsetHeight, top = floor - tall - GAP / 2;
      if (tag && tag.width && top < tag.bottom + 4 && (left + right + wide) / 2 > tag.left - GAP && tag.left - GAP - left >= wide) right = tag.left - GAP;      // beside the price tag, where it hangs that low
      put(left, top, right - left); const over = !!tag && !!tag.width && top < tag.bottom && (left + right + wide) / 2 > tag.left && (left + right - wide) / 2 < tag.right, less = { ...space, over, bottom: space.bottom + tall + GAP * 1.5 };      // over: there is no room for the price tag
      if (out || over || !tag || !tag.width) return less;      // the window stands in the middle too, and moves aside only as far as the price tag comes over it
      const w = innerWidth - space.left - space.right, half = Math.min(w / 2, (innerHeight - less.bottom - space.top) * .25 + GAP), aside = space.left + w / 2 + half - tag.left; return aside > 0 && w / 2 - aside >= half ? { ...less, right: space.right + aside * 2 } : less;
    }
  };
}
