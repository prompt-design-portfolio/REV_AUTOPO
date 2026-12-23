// Shading maps, the paper texture and the tag: resized and saved as small WebP files.
const sharp = require('sharp'), fs = require('fs'), path = require('path');
const [, , raw, site] = process.argv;
const jobs = [
  ['window-ao.png', 'window-ao.webp', 1024, { quality: 82 }, true], ['gift-ao.png', 'gift-ao.webp', 1024, { quality: 80 }, true],
  ['linen-normal.png', 'linen-n.webp', 512, { quality: 82 }], ['linen-rough.png', 'linen-r.webp', 256, { quality: 70 }, true], ['satin-normal.png', 'satin-n.webp', 512, { quality: 78 }], ['tag-card.png', 'tag.webp', 896, { quality: 88 }]
];
(async () => {
  for (const [from, to, width, opt, grey] of jobs) {
    const f = path.join(raw, from); if (!fs.existsSync(f)) continue;
    let p = sharp(f).resize({ width, withoutEnlargement: true }).removeAlpha(); if (grey) p = p.greyscale();
    await p.webp({ effort: 6, ...opt }).toFile(path.join(site, 'textures', to));
  }
})();
