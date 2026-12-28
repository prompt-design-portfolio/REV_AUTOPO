// Rick, the installation film and the warranty during the game. Where there is room the three stand in a row in the panel.
// On a phone one button at the top opens them, in the place of the tiles and the slider, so the window keeps its size.
export function createPeople({ dock, pill, back, words, rick, ready, onRick, onOpen }) {
  const cards = dock.querySelector('#cards'), label = pill.querySelector('span');
  const idle = () => words.meet || words.rick;
  let open = false;
  label.textContent = idle(); back.firstElementChild.textContent = words.back || words.explore;

  function set(yes) {
    if (open === yes) return;
    dock.style.minHeight = yes ? dock.offsetHeight + 'px' : '';      // the panel keeps its size, and so does the window above it
    open = yes; dock.classList.toggle('meeting', yes); if (words.meet) pill.setAttribute('aria-expanded', yes);
  }
  const api = {
    get open() { return open; },
    show() { set(true); onOpen(); [...cards.children].find(b => b.offsetParent).focus({ preventScroll: true }); },
    close(focus) { if (!open) return; set(false); if (focus) pill.focus({ preventScroll: true }); },
    // while Rick talks, the same button stops him
    talking(yes) {
      pill.classList.toggle('stops', yes);
      if (!words.meet) pill.setAttribute('aria-pressed', yes);
      if (words.meet) { if (yes) pill.removeAttribute('aria-expanded'); else pill.setAttribute('aria-expanded', open); }
      label.textContent = yes && words.meet ? words.back || words.explore : idle();
    }
  };
  pill.addEventListener('click', () => { if (!ready()) return; if (rick() && rick().on) onRick(); else if (!words.meet) onRick(); else if (open) api.close(); else api.show(); });
  back.addEventListener('click', () => api.close(true));
  api.talking(false);
  return api;
}
