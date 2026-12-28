// What the live window and the picture version have in common when a part is moved by hand.
// x goes from 0, where the part waits, to 1, all the way.
import { clamp } from './motion.js';

export const LABELS = {
  glass: [['outer', 'Outer pane', .16], ['lowe', 'Low-E coating', .36], ['space', 'Insulating space', .56], ['inner', 'Inner pane', .76]],
  seal: [['seal', 'Bulb seal', 0]]
};
// the sounds, and how far along each one is heard
const SOUNDS = {
  open: [[.03, 'slide', { gain: .5 }], [.985, 'seat']],
  tilt: [[.04, 'tilt'], [.985, 'seat', { gain: .6 }]],
  glass: [[.12, 'glass1'], [.36, 'glass2'], [.60, 'glass3'], [.84, 'glass4']],
  lock: [[.32, 'lock_snap'], [.88, 'lock_snap', { rate: 1.05 }]],
  seal: [[.03, 'slide', { gain: .3 }], [.88, 'seal']],
  grid: [[.04, 'grid'], [.97, 'grid', { rate: 1.12 }]]
};
// a sound is heard on the way there, not on the way back, and not again within a third of a second
export function listen(cue) {
  const last = {};
  return (part, from, to, force = 1) => {      // force: a part that arrives faster is heard louder
    for (const [at, name, how] of SOUNDS[part] || []) {
      if (from >= at || to < at) continue;
      const now = performance.now(), id = part + at;
      if (now - (last[id] || -1e9) < 330) continue;
      last[id] = now; cue(name, name === 'seat' || name === 'seal' ? { ...how, gain: (how?.gain ?? 1) * force } : how);
    }
  };
}
export const words = (part, x) => (LABELS[part] || []).filter(l => clamp(x) >= l[2]).length;
