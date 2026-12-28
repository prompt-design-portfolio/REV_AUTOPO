// Which part of the window puts right what a visitor told us, for the words as well as for the picture.
export const CURES = { drafts: ['seal'], noise: ['seal'], clean: ['tilt'], fogged: ['glass'], old: ['open', 'color'], looks: ['color'] };
export const cures = (id, part) => (CURES[id] || []).includes(part);
