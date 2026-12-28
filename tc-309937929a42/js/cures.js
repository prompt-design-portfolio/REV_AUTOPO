// Which part of the window puts right what a visitor told us, for the words as well as for the picture. An answer that is
// not here has no trouble to show: the window is new and white from the start.
export const CURES = { drafts: ['seal'], noise: ['seal'], clean: ['tilt'], fogged: ['glass'] };
export const cures = (id, part) => (CURES[id] || []).includes(part);
