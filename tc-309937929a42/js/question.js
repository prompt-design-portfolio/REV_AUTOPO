// The gift tag that drops in once the box is open, with one question on it. One tap answers it.
export function createQuestion({ box, question, reduced, onAnswer }) {
  const title = box.querySelector('h2'), choices = box.querySelector('.choices'), tag = box.querySelector('.note');
  let open = false, leaving = null, readable = 0;

  title.textContent = question.ask;
  for (const a of question.answers) {
    const b = document.createElement('button'), words = document.createElement('span');
    b.type = 'button'; b.dataset.answer = a.id; b.className = a.quiet ? 'link on-paper' : 'choice'; words.textContent = a.label; b.append(words);
    if (a.quiet) tag.append(b); else choices.append(b);
  }
  // an odd one out takes the whole row
  choices.classList.toggle('odd', choices.children.length % 2 === 1);
  const buttons = [...box.querySelectorAll('button')];

  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !open) return;
    if (e.detail && performance.now() < readable) return;      // a finger that was already on its way when the tag came down
    open = false; b.classList.add('chosen');
    onAnswer(b.dataset.answer);
  });

  return {
    title,
    // falls the length of its cord, swings once and hangs still
    drop() {
      open = true; leaving = null; readable = performance.now() + (reduced() ? 400 : 700); buttons.forEach(b => b.classList.remove('chosen')); box.getAnimations().forEach(a => a.cancel());
      if (reduced()) { box.animate([{ opacity: 0 }, { opacity: 1 }], 250); return; }
      box.animate([
        { transform: 'translateY(-70vh) rotate(-7deg)', easing: 'cubic-bezier(.45,0,.75,.6)' }, { transform: 'translateY(10px) rotate(2.2deg)', offset: .5, easing: 'ease-out' },
        { transform: 'translateY(-5px) rotate(-1.3deg)', offset: .7, easing: 'ease-in-out' }, { transform: 'translateY(1px) rotate(.5deg)', offset: .87, easing: 'ease-in-out' }, { transform: 'none' }], 720);
    },
    // the choice shows for a moment, then the tag is pulled back up
    leave() {
      return leaving ||= box.animate(reduced() ? [{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0 }]
        : [{ transform: 'none' }, { transform: 'none', offset: .3, easing: 'ease-out' }, { transform: 'translateY(8px)', offset: .48, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: 'translateY(-90vh) rotate(4deg)' }],
      { duration: reduced() ? 240 : 460, fill: 'forwards' }).finished.catch(() => {});
    }
  };
}
