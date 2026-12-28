// The lock with three keyholes, and the keys that fly into it. Ahead of them, the step that is already done: the opened box.
const slotArt = '<span class="slot"><svg viewBox="0 0 56 56"><use href="#slot"/></svg><svg class="bow" viewBox="0 0 48 48"><use href="#key-bow"/></svg></span>';
const boxArt = '<span class="first-step"><svg viewBox="0 0 44 44"><use href="#step-box"/></svg></span>';
const keyArt = '<div class="s"><svg height="56" viewBox="0 0 48 56"><use href="#key-blade"/></svg></div><div class="b"><svg viewBox="0 0 48 48" height="48"><use href="#key-bow"/></svg><i class="g"></i></div>';

const clamp = x => Math.max(0, Math.min(1, x));
const part = (t, a, b) => clamp((t - a) / (b - a));
const out = x => 1 - Math.pow(1 - x, 3);
const back = x => 1 + 2.4 * Math.pow(x - 1, 3) + 1.4 * Math.pow(x - 1, 2);

export function createLock(rail, fx, reduced, headStart, boxOpened) {
  rail.innerHTML = (headStart ? boxArt : '') + slotArt.repeat(3);
  const slots = [...rail.querySelectorAll('.slot')];

  function show(count) {
    slots.forEach((s, i) => { s.classList.toggle('has', i < count); s.classList.remove('pulse', 'lit'); s.querySelector('.bow').style.transform = ''; });
    rail.setAttribute('aria-label', `${boxOpened ? boxOpened + ' ' : ''}Three key slots. ${count} filled.`);
  }
  function seat(i) {
    show(i + 1);
    if (reduced()) return;
    slots[i].classList.add('pulse');
    rail.classList.remove('bump'); void rail.offsetWidth; rail.classList.add('bump');
  }

  // 0.62 s from the part's stop: pops out, hangs and catches the light, then curves in, gathering speed,
  // and the blade goes into the keyhole.
  function fly(i, from) {
    if (reduced()) { seat(i); slots[i].querySelector('.bow').animate([{ opacity: 0 }, { opacity: 1 }], 250); return Promise.resolve(); }
    return new Promise(done => {
      const el = document.createElement('div'); el.className = 'fly'; el.innerHTML = keyArt; el.style.opacity = 0; fx.append(el);
      const blade = el.querySelector('.s'), glint = el.querySelector('.g'), began = performance.now();
      let over = false;
      const finish = () => { if (over) return; over = true; el.remove(); seat(i); done(); };
      const frame = now => {
        if (over) return;
        const t = (now - began) / 1000;
        const hole = slots[i].getBoundingClientRect(), to = { x: hole.left + hole.width / 2, y: hole.top + hole.height / 2 };
        const up = { x: from.x, y: from.y - 46 };
        const pop = part(t, 0, .16), go = part(t, .27, .62), k = Math.pow(go, 2.1);
        // the bend: out to the side it already leans to, then down onto the plate
        const side = from.x < to.x ? -1 : 1, bend = { x: up.x + side * 34 + (to.x - up.x) * .25, y: Math.min(up.y, to.y) - 34 };
        const hang = Math.sin(part(t, .1, .27) * Math.PI) * 4;
        const x = (1 - k) * (1 - k) * up.x + 2 * k * (1 - k) * bend.x + k * k * to.x;
        const y0 = from.y + (up.y - from.y) * out(pop) - hang;
        const y = go ? (1 - k) * (1 - k) * up.y + 2 * k * (1 - k) * bend.y + k * k * to.y : y0;
        const big = 1.25 * back(pop) * (1 - k) + (hole.width * 38 / 44 / 48) * k + (pop < 1 ? .2 * (1 - pop) : 0);
        const lean = side * (go ? 26 * Math.sin(Math.min(1, k * 1.05) * Math.PI) : -9 * Math.sin(part(t, 0, .27) * Math.PI));
        el.style.opacity = part(t, 0, .05);
        // the turning centre is the middle of the key's head
        el.style.transform = `translate(${x - 24}px,${y - 24}px) scale(${Math.max(.05, big)}) rotate(${lean}deg)`;
        el.style.transformOrigin = '24px 24px';
        blade.style.transform = `scaleY(${1 - .94 * part(k, .72, 1)})`;
        blade.style.opacity = 1 - part(k, .9, 1);
        glint.style.backgroundPosition = `${-50 + 130 * part(t, .1, .34)}px 0`;
        if (t >= .62) finish(); else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      setTimeout(finish, 900);   // in case the page is in the background
    });
  }
  return { rail, slots, show, fly };
}
