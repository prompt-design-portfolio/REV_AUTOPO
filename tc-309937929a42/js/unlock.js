// The unlock, second by second. Times are from the landing of the third key.
//   0.00 lights go down, the lock rises to the middle     0.50 stillness
//   0.95 a hair back, strain, snap: three keys as one     1.21 the click: all three light up
//   1.26 light runs along the bar
//   1.36 a flash, the bar splits, the reward card comes forward     1.90 the button works     2.05 one sweep of light
const wait = ms => new Promise(r => setTimeout(r, ms));

export function createUnlock({ dock, lock, fx, reward, card, shine, show, audio, buzz, reduced }) {
  function run({ onShown, onReadable, onReady }) {
    const { rail, slots } = lock, moves = [];
    let skipped = false, ended = false, wake = null;
    const until = ms => (skipped ? Promise.resolve() : Promise.race([wait(Math.max(0, ms - (performance.now() - began))), new Promise(r => { wake = r; })]));
    const settle = [];   // movements to undo at the end: the lock goes back to its place, unseen
    const move = (el, frames, options) => { const m = el.animate(frames, { fill: 'both', ...options }); moves.push(m); if (rail.contains(el)) settle.push(m); return m; };
    const began = performance.now(), calm = reduced();

    const finish = () => {
      if (ended) return; ended = true;
      onReady();
      settle.forEach(m => m.cancel()); rail.style.visibility = '';
      setTimeout(() => fx.replaceChildren(), skipped ? 0 : 700);
    };

    (async () => {
      show.dim(); audio.play('lights_down');
      const r = rail.getBoundingClientRect();
      const size = Math.min(2, (innerWidth - 48) / r.width, innerWidth < 640 ? 1.42 : 2);
      const dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight * .47 - (r.top + r.height / 2);
      if (calm) move(rail, [{ opacity: 1 }, { opacity: 0, offset: .45 }, { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(${size})`, offset: .46 }, { opacity: 1, transform: `translate(${dx}px,${dy}px) scale(${size})` }], { duration: 500 });
      else move(rail, [{ transform: 'none' }, { transform: `translate(${dx}px,${dy}px) scale(${size})` }], { duration: 500, easing: 'cubic-bezier(.45,.02,.12,1)' });

      await until(950); if (ended) return;
      if (!skipped) {
        audio.play('turn');
        if (!calm) for (const s of slots) move(s.querySelector('.bow'), [
          { transform: 'rotate(0)', easing: 'ease-out' }, { transform: 'rotate(-9deg)', offset: .26, easing: 'linear' }, { transform: 'rotate(-6deg)', offset: .36 }, { transform: 'rotate(-9deg)', offset: .46, easing: 'cubic-bezier(.7,0,.9,.6)' },
          { transform: 'rotate(97deg)', offset: .84, easing: 'ease-out' }, { transform: 'rotate(90deg)' }], { duration: 310 });
      }
      await until(1210); if (ended) return;
      if (!skipped && !calm) slots.forEach(s => s.classList.add('lit'));
      await until(1260); if (ended) return;
      const R = rail.getBoundingClientRect(), midY = R.top + R.height / 2, midX = R.left + R.width / 2;
      if (!skipped && !calm) {
        audio.play('seam');
        const seam = document.createElement('div'); seam.className = 'seam';
        Object.assign(seam.style, { left: R.left + 4 + 'px', width: R.width - 8 + 'px', top: midY - 2 + 'px' }); fx.append(seam);
        move(seam, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 100, easing: 'ease-in' });
      }
      await until(1360); if (ended) return;
      audio.play('unlock'); show.burst(); buzz(160);
      reward.hidden = false; onShown();
      if (skipped) { rail.style.visibility = 'hidden'; fx.replaceChildren(); card.animate([{ opacity: 0, transform: calm ? 'none' : 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' }); }
      else {
        rail.style.visibility = 'hidden';
        if (calm) move(card, [{ opacity: 0 }, { opacity: 1 }], { duration: 340 });
        else {
          fx.replaceChildren();
          split(rail, R, size, move);
          // the light comes with the sound: the whole screen at once, then the bloom around the lock
          const bloom = document.createElement('div'), flash = document.createElement('div'); bloom.className = 'bloom'; flash.className = 'flash'; Object.assign(bloom.style, { left: midX + 'px', top: midY + 'px' }); reward.prepend(bloom, flash);
          move(flash, [{ opacity: .95 }, { opacity: .95, offset: .24, easing: 'ease-out' }, { opacity: 0 }], { duration: 250 }).finished.then(() => flash.remove(), () => flash.remove());
          move(bloom, [{ opacity: 1, transform: 'scale(.55)' }, { opacity: 1, transform: 'scale(.62)', offset: .05, easing: 'ease-out' }, { opacity: .82, transform: 'scale(.86)', offset: .3, easing: 'ease-in-out' }, { opacity: 0, transform: 'scale(1.05)' }], { duration: 950 }).finished.then(() => bloom.remove(), () => bloom.remove());
          move(card, [
            { transform: 'translate3d(0,24px,-2600px) rotateX(24deg)', opacity: 0, easing: 'cubic-bezier(.1,.7,.25,1)' },
            { opacity: 0, offset: .1 }, { opacity: 1, offset: .24 },
            { transform: 'translate3d(0,-3px,46px) rotateX(-4deg)', opacity: 1, offset: .58, easing: 'ease-in-out' },
            { transform: 'translate3d(0,1px,-12px) rotateX(1.2deg)', offset: .82, easing: 'ease-in-out' }, { transform: 'none', opacity: 1 }], { duration: 600 });
        }
      }
      await until(1700); if (ended) return; onReadable();
      await until(1900); if (ended) return; finish();
      if (!calm) { await wait(skipped ? 500 : 150); if (!reward.hidden) { audio.play('shine'); shine.animate([{ transform: 'translateX(-120%) skewX(-16deg)' }, { transform: 'translateX(120%) skewX(-16deg)' }], { duration: 700, easing: 'cubic-bezier(.4,0,.5,1)' }); } }
    })();

    return {
      skip() { if (performance.now() - began < 300 || ended) return; skipped = true; if (wake) wake(); },
      cancel() { if (ended) return; ended = true; if (wake) wake(); moves.forEach(m => m.cancel()); fx.replaceChildren(); rail.style.visibility = ''; reward.hidden = true; }
    };
  }

  // two halves of the plate fall away from each other; the keys leave with the upper one
  function split(rail, R, size, move) {
    const part = (clip, keep) => {
      const holder = document.createElement('div'); holder.className = 'half';
      Object.assign(holder.style, { left: R.left + 'px', top: R.top + 'px', width: R.width + 'px', height: R.height + 'px' });
      const c = rail.cloneNode(true); c.removeAttribute('id');
      c.classList.remove('bump'); c.querySelectorAll('.slot').forEach(s => s.classList.remove('pulse', 'lit'));   // or they would play again in the copy
      Object.assign(c.style, { visibility: 'visible', transform: `scale(${size})`, transformOrigin: '0 0', width: R.width / size + 'px', clipPath: clip });
      c.querySelectorAll('.bow').forEach(b => { b.style.transform = 'rotate(90deg)'; if (!keep) b.remove(); });
      if (keep) { c.style.background = 'none'; c.style.boxShadow = 'none'; c.classList.add('bare'); c.querySelectorAll('svg:not(.bow)').forEach(s => s.remove()); }
      holder.append(c); fx.append(holder); return holder;
    };
    const away = { duration: 520, easing: 'cubic-bezier(.12,.7,.3,1)' };
    const up = [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .4 }, { transform: 'translateY(-34vh) scale(1.35) rotate(-4deg)', opacity: 0 }];
    move(part('inset(-30px -30px 50% -30px)'), up, away);
    move(part('inset(50% -30px -30px -30px)'), [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: .4 }, { transform: 'translateY(34vh) scale(1.35) rotate(3deg)', opacity: 0 }], away);
    move(part('none', true), up, away);
  }

  return { run };
}
