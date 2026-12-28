// See it on a home: a button at the lower edge of the picture, for as long as the colors are out. It shows the window on a whole
// house. There it changes the house, and a quieter one leads back to the window. The words are in js/copy.js, under color.
import { homeWords, houseWords, houses } from './message.js';

const GAP = 8, HOUSE = '<i><svg viewBox="0 0 28 28" aria-hidden="true"><use href="#i-house"/></svg></i>', BACK = '<i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 5.500 4.500 12 11 18.500"/></svg></i>';

export function createHome({ after, back, onSee, onBack, onChange }) {
  if (!homeWords || !houses.length) return null;      // not approved: no button, and the colors work without it
  const box = document.createElement('div'), make = (name, art) => { const b = document.createElement('button'); b.type = 'button'; b.className = name; b.innerHTML = art + '<span></span>'; return b; }, main = make('h-main', HOUSE), quiet = make('h-back', BACK);
  box.id = 'home'; box.hidden = true; quiet.lastChild.textContent = back; box.append(quiet, main); after.after(box);
  let out = false, shown = false, broken = false;
  function write() { main.lastChild.textContent = out ? houseWords : homeWords; main.hidden = out && !houseWords; quiet.hidden = !out; box.classList.toggle('out', out); }
  main.addEventListener('click', () => (out ? onChange() : onSee())); quiet.addEventListener('click', () => { onBack(); main.focus({ preventScroll: true }); });
  write();
  return {
    // how high the free space has to be, so that there is room for the button and for the window beside or above it
    room(tag) { return shown ? main.offsetHeight + Math.max(56, (tag || 0) + 10) : 0; },
    show(yes) { if (!yes) broken = false; shown = yes && !broken; box.hidden = !shown; if (!yes) box.classList.remove('lit'); },
    // the house did not come: no button until the colors are taken up again. Says whether the finger or the keyboard was on it
    gone() { const on = box.contains(document.activeElement); broken = true; box.hidden = true; return on; },
    // they have picked something: now is the time to look at it on a home. One soft ring of light, once
    light() { if (!out) box.classList.add('lit'); },
    set out(yes) { if (out !== yes) { out = yes; if (yes) box.classList.remove('lit'); write(); } },
    // Where it stands, and what is left of the free space for the window or the house. It lies on neither of them, nor on the price tag:
    // under the picture where there is room for that, and on low screens in two lines beside it
    lay(space) {
      if (!shown || !box.offsetParent) return space; const w = innerWidth - space.left - space.right, h = innerHeight - space.top - space.bottom, tag = space.tag, floor = innerHeight - space.bottom;
      let low = h < (out ? 175 : 290); const wide = () => quiet.offsetWidth + (main.hidden ? 0 : GAP + main.offsetWidth) > w - GAP * 2;
      box.classList.remove('near', 'two', 'low', 'tiny'); if (out && !low) for (const smaller of ['near', 'two']) if (wide()) box.classList.add(smaller);      // both in one row, as large as there is room for
      if (out && !low && wide()) { box.classList.remove('near', 'two'); low = true; } box.classList.toggle('low', low);
      // hardly any room, on a small phone with large text: the house needs it more than the words on its buttons
      const under = () => !tag || !tag.width || floor - Math.max(main.offsetHeight, quiet.offsetHeight) - 2 > tag.bottom + 2, both = () => (under() ? Math.max(main.offsetWidth, tag ? tag.width : 0) : main.offsetWidth + GAP + tag.width);
      if (out && low && w - quiet.offsetWidth - both() - GAP * 4 < 100) box.classList.add('tiny'); const width = main.offsetWidth, tall = Math.max(main.offsetHeight, quiet.offsetHeight), put = (b, x) => { b.style.left = Math.round(x) + 'px'; b.style.top = Math.round(floor - tall - 2) + 'px'; };
      if (!low) {
        const both = out ? quiet.offsetWidth + (main.hidden ? 0 : GAP + width) : width, x = space.left + (w - both) / 2; put(quiet, x); put(main, out ? x + quiet.offsetWidth + GAP : x);
        return { ...space, bottom: space.bottom + tall + GAP };
      }
      const right = under(), side = width + GAP * 2;
      if (out) { put(quiet, space.left + GAP); put(main, right ? innerWidth - space.right - width - GAP : space.left + GAP * 2 + quiet.offsetWidth); return { ...space, left: space.left + quiet.offsetWidth + GAP * 2 + (right ? 0 : width + GAP), right: space.right + (right && !main.hidden ? side : 0) }; }
      put(main, right ? innerWidth - space.right - width - GAP : space.left + GAP); const half = h * .36, short = Math.max(0, half + side - w / 2) * 2;      // the window stands in the middle, and only moves aside as far as it has to
      return { ...space, [right ? 'right' : 'left']: space[right ? 'right' : 'left'] + Math.min(short, w * .45) };
    }
  };
}
