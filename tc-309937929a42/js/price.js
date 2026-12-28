// The gift as a price. During the game the regular price hangs on the window on a paper tag. At the unlock it comes
// forward on the card, a cut goes through it, and the new price counts down into its place.
const el = (tag, name, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...kids); return e; };
const wait = ms => new Promise(r => setTimeout(r, ms));

export function createPrice({ price, tag, card, small, reduced, audio, buzz, onSize = () => {} }) {
  const { dollars, month } = price, was = dollars(price.was), now = dollars(price.now);

  /* the tag on the window */
  const number = el('b', '', was);
  const glint = el('i', 'glint');
  tag.querySelector('.p-tag').append(el('span', 'p-word', price.regular), number, ' ', el('span', 'p-each', price.each), glint);
  let hung = false, later = 0;
  // once it has been read it makes room for the window. Only a phone needs the room (css/app.css)
  function shrink() {
    if (!hung) return;
    const paper = tag.querySelector('.p-tag'), was = paper.getBoundingClientRect(); tag.classList.add('less'); onSize(); const is = paper.getBoundingClientRect();
    if (reduced() || !is.width || was.width - is.width < 2) return;
    paper.animate([{ transform: `translate(${was.left + was.width / 2 - is.left - is.width / 2}px,0) scale(${was.width / is.width},${was.height / is.height})` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,0,.15,1)' });
  }
  function hang(drop) {
    if (hung) return;
    hung = true; tag.hidden = false;
    tag.classList.toggle('less', !drop); clearTimeout(later); if (drop) later = setTimeout(shrink, 2700); onSize();
    if (reduced()) { tag.animate([{ opacity: 0 }, { opacity: 1 }], 250); return; }
    if (!drop) return;
    audio.play('whoosh', { gain: .4 });
    tag.animate([
      { transform: 'translateY(-60vh) rotate(9deg)', easing: 'cubic-bezier(.45,0,.75,.6)' }, { transform: 'translateY(8px) rotate(-5deg)', offset: .5, easing: 'ease-out' },
      { transform: 'translateY(-3px) rotate(3deg)', offset: .7, easing: 'ease-in-out' }, { transform: 'rotate(-1.2deg)', offset: .87, easing: 'ease-in-out' }, { transform: 'none' }], 900);
    glint.animate([{ transform: 'translateX(-130%) skewX(-16deg)' }, { transform: 'translateX(130%) skewX(-16deg)' }], { duration: 800, delay: 950, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'backwards' });
  }
  function takeDown() { hung = false; clearTimeout(later); tag.hidden = true; }
  // a key has gone in: the tag feels it
  function nudge() { if (hung && !reduced()) tag.animate([{ transform: 'none' }, { transform: 'rotate(-7deg)', offset: .2 }, { transform: 'rotate(5deg)', offset: .45 }, { transform: 'rotate(-2.5deg)', offset: .7 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' }); }

  /* the same offer in words on the small paper tags. Read aloud, it says which price is which */
  for (const s of small) { const seen = el('span', '', el('s', '', was), ` ${now} ${price.each}`); if (month) seen.append(el('small', '', month.each)); seen.setAttribute('aria-hidden', true); s.replaceChildren(el('span', 'sr', price.said), seen); }

  /* the card */
  const old = el('s', 'p-was', was, el('i')), word = el('span', 'p-word', price.regular), each = el('span', 'p-each', price.done), big = el('b', '', now), save = price.save ? el('span', 'p-save', price.save) : '';
  const [before, after = ''] = month ? month.each.split(month.pay) : [], pay = month ? el('span', 'p-month', el('span', '', before, el('strong', '', month.pay), after), el('small', '', month.plan)) : '';
  const seen = el('span', 'r-price', el('span', 'p-line', word, ' ', old), big, el('span', 'p-line', each, ' ', save), pay);
  seen.setAttribute('aria-hidden', true); card.classList.add('priced'); card.querySelector('.r-big').replaceChildren(el('span', 'sr', [price.said, month && month.plan].filter(Boolean).join(' ')), seen);
  const cut = old.lastChild, late = [big, save, pay].filter(Boolean);
  let moves = [], run = 0;
  const move = (e, frames, options) => { const m = e.animate(frames, { fill: 'both', ...options }); moves.push(m); return m; };
  // everything in its last place: also what somebody sees who taps on before the end
  function finish() { run++; moves.forEach(m => m.cancel()); moves = []; big.textContent = now; }

  // before the card comes forward: the old price stands large where the new one will be
  let from = null, middle = {};
  function prepare() {
    finish(); if (reduced()) return;
    move(cut, [{ transform: 'rotate(-7deg) scaleX(0)' }, { transform: 'rotate(-7deg) scaleX(0)' }], { duration: 1 });
    for (const e of late) move(e, [{ opacity: 0 }, { opacity: 0 }], { duration: 1 });
    from = null;
  }
  // measured once the card has a size
  function place() {
    if (reduced()) return;
    const a = old.getBoundingClientRect(), b = big.getBoundingClientRect(), k = b.height / a.height * .94;
    from = `translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${k})`;
    move(old, [{ transform: from }, { transform: from }], { duration: 1 });
    // the words beside them stand in the middle until what belongs next to them arrives
    for (const [name, e] of Object.entries({ word, each })) {
      const w = e.getBoundingClientRect(); middle[name] = `translateX(${b.left + b.width / 2 - w.left - w.width / 2}px)`;
      move(e, [{ transform: middle[name] }, { transform: middle[name] }], { duration: 1 });
    }
  }
  async function reveal() {
    if (reduced()) return;
    const mine = ++run, on = () => mine === run && old.isConnected && !!old.offsetParent;
    await wait(420); if (!on()) return;                  // long enough to read the old price once more
    audio.play('seam'); buzz(30);
    move(cut, [{ transform: 'rotate(-7deg) scaleX(0)' }, { transform: 'rotate(-7deg) scaleX(1)' }], { duration: 170, easing: 'cubic-bezier(.6,0,.9,.6)' });
    move(old, [{ transform: from }, { transform: from + ' rotate(-2.5deg)', offset: .5 }, { transform: from }], { duration: 260, delay: 120 });
    await wait(420); if (!on()) return;
    audio.play('unlatch'); move(word, [{ transform: middle.word }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3,0,.1,1)' }); move(old, [{ transform: from }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.4,0,.15,1)' });
    await wait(200); if (!on()) return;
    move(big, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
    const began = performance.now(), long = 780;
    await new Promise(done => {
      const tick = t => {
        if (!on()) return done();
        const x = Math.min(1, Math.max(0, (t - began) / long)), n = price.now + (price.was - price.now) * Math.pow(1 - x, 3);
        big.textContent = dollars(x < 1 ? Math.round(n / 10) * 10 : price.now);
        if (x < 1) requestAnimationFrame(tick); else done();
      };
      requestAnimationFrame(tick); setTimeout(() => { if (mine === run) big.textContent = now; done(); }, long + 400);      // a page in the background gets no pictures
    });
    if (!on()) return;
    audio.play('land', { gain: .7 }); buzz(60);
    move(big, [{ transform: 'scale(1)' }, { transform: 'scale(1.13)', offset: .3, easing: 'ease-in-out' }, { transform: 'scale(1)' }], { duration: 340, easing: 'ease-out' });
    if (save) move(each, [{ transform: middle.each }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3,0,.1,1)' });
    if (save) move(save, [{ opacity: 0, transform: 'scale(1.5) rotate(-6deg)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: 120, easing: 'cubic-bezier(.3,0,.2,1)' });
    if (!pay) return;
    await wait(650); if (!on()) return;                  // the new price has a moment to itself
    audio.play('seat', { gain: .8 }); buzz(18);
    move(pay, [{ opacity: 0, transform: 'translateY(16px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1.15)' });
  }
  return { hang, takeDown, nudge, prepare, place, reveal, finish };
}
