#!/usr/bin/env node
// Makes the two emails from the words in copy.json. Nothing to install, only Node.
//   node email/build.mjs            makes the draft in email/preview
//   node email/build.mjs --final    makes the emails to send, in email/final
//                                   (refuses while any line still says TO BE CONFIRMED)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const MARK = 'TO BE CONFIRMED: ';
const MARKED = /to\s+be\s+confirmed/i;                    // also catches a marker that was only half deleted
export const DRAFT = 'Draft: not approved';
export const APPROVED = {
  heading: 'Improving your home this year?',
  line: "This one's on us.",
  button: 'Open your gift',
  offer: 'Buy one, get one 40% off',
  estimate: 'Get my free estimate'
};
export const PLACEHOLDERS = ['UNSUBSCRIBE_LINK', 'POSTAL_ADDRESS', 'IMAGE_ADDRESS', 'CODE', 'DROP', 'PAGE_ADDRESS', 'OFFER_ENDS', 'PRIVACY_LINK'];
const EMAILS = { first_email: 'first', reminder_email: 'reminder' };
const NEEDED = {
  first_email: ['text', 'picture_description'],
  reminder_email: ['heading', 'text', 'picture_description'],
  both_emails: ['offer_label', 'offer_ends', 'next_step', 'company', 'advertisement', 'unsubscribe']
};

// Wording that must never appear. The build stops and says why.
export const NEVER = [
  ['mentions a permit', /\bpermit/i],
  ['greets the reader or leaves room for a name', /\b(?:dear|hi|hello|hey)\b|\b(?:first|last|full)[ _-]?name\b|\b(?:mr|mrs|ms)\.?\s/i],
  ['suggests we know who or where the reader is', /\bwe (?:noticed|saw|know|heard)\b|\byour (?:project|renovation|remodel|address|street|neighborhood|neighbou?rs?|records?)\b|\bpublic records?\b|\bhomeowner\b/i],
  ['makes an energy, tax or payback claim', /\benergy\b|\btax\b|\bcredits?\b|\brebates?\b|pays? for (?:itself|themselves)|\bsav(?:e|es|ings?)\b/i],
  ['rushes the reader or hints at chance', /\bhurry\b|\bact (?:now|fast)\b|\blast chance\b|\bonly \d+|\bleft\b|\bcountdown\b|\bexpir(?:es|ing) soon\b|\burgent\b|\bwin(?:ner|ners|ning)?\b|\bprize\b|\bspin\b|\blucky\b|\blimited time\b/i],
  ['looks like a reply, an order or a delivery notice', /^\s*(?:re|fwd?)\s*:|\byour (?:order|delivery|package|shipment)\b|\btracking number\b|\bdelivered\b/i],
  ['has a price, rating, review or license number that needs proof', /\$\s?\d|\b\d(?:\.\d)?[ -]?stars?\b|\brated\b|\breviews?\b/i],
  ['has a phone number', /\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/],
  ['has a link or an email address typed in', /https?:|www\.|\S@\S/i]
];

export function loadCopy(file = join(HERE, 'copy.json')) {
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`copy.json cannot be read. A quotation mark or comma is probably missing.\n  ${e.message}`); }
}

export function lines(copy) {
  return ['approved', 'first_email', 'reminder_email', 'both_emails'].flatMap(part =>
    Object.entries(copy[part] || {}).map(([key, text]) => [`${part} > ${key}`, text]));
}
export const markedLines = copy => lines(copy).filter(([, t]) => MARKED.test(t)).map(([where]) => where);

export function problems(copy) {
  const found = [];
  for (const [key, words] of Object.entries(APPROVED))
    if (copy.approved?.[key] !== words) found.push(`approved > ${key}: must stay exactly: ${words}`);
  for (const [part, keys] of Object.entries(NEEDED)) for (const key of keys)
    if (!copy[part]?.[key]?.trim()) found.push(`${part} > ${key}: is empty`);
  for (const part of Object.keys(EMAILS)) for (const kind of ['subject', 'preview'])
    if (!choices(copy[part], kind).length) found.push(`${part}: needs at least one ${kind} line`);
  if (!['animated', 'still'].includes(copy.settings?.picture)) found.push('settings > picture: must be animated or still');
  if (!['yes', 'no'].includes(copy.settings?.privacy_link)) found.push('settings > privacy_link: must be yes or no');
  if (copy.settings?.privacy_link === 'yes' && !copy.both_emails?.privacy) found.push('both_emails > privacy: is empty');
  for (const [where, text] of lines(copy)) {
    if (typeof text !== 'string') { found.push(`${where}: must be words between quotation marks`); continue; }
    for (const [why, pattern] of NEVER) if (pattern.test(unmark(text))) found.push(`${where}: ${why}`);
    for (const [whole, name] of text.matchAll(/\{\{\s*(.*?)\s*\}\}/g)) if (name !== 'OFFER_ENDS') found.push(`${where}: ${whole} may not be used in the wording`);
    if (/[{}]/.test(text.replaceAll('{{OFFER_ENDS}}', ''))) found.push(`${where}: has a stray { or }`);
  }
  return found;
}

const unmark = t => t.replace(/^\s*to\s+be\s+confirmed\s*:?\s*/i, '');
const choices = (part, kind) => [1, 2, 3].map(n => part?.[`${kind}_${n}`]).filter(t => t?.trim()).map(unmark);
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = t => esc(unmark(t || ''));

export const LINK = '{{PAGE_ADDRESS}}?c={{CODE}}&ch=email&d={{DROP}}';
export const USPS_LINK = '{{PAGE_ADDRESS}}?ch=id&d={{DROP}}';

const HEAD = "Montserrat,'Segoe UI',Helvetica,Arial,sans-serif";
const BODY = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function html(copy, name, draft) {
  const own = copy[name], all = copy.both_emails, ok = copy.approved, link = esc(LINK);
  const reminder = name === 'reminder_email';
  const heading = reminder ? words(own.heading) : words(ok.heading);
  const subject = esc(choices(own, 'subject')[0]);
  const alt = `${words(own.picture_description)}. ${words(ok.button)}.`;
  const still = copy.settings.picture === 'still';
  const footLink = `color:#0164b4;text-decoration:underline;display:inline-block;padding:12px 10px;`;
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${subject}</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>table{border-collapse:collapse}td,h1,h2,p,a,span{font-family:Arial,sans-serif !important}</style>
<![endif]-->
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
body{margin:0;padding:0;width:100%;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
img{border:0;-ms-interpolation-mode:bicubic}
@media (max-width:480px){
 .h1{font-size:28px !important;padding:0 !important}
 .h2{font-size:22px !important}
 .side{padding-left:20px !important;padding-right:20px !important}
}
@media (prefers-color-scheme:dark){
 .ground{background-color:#0a1626 !important}
 .card{background-color:#13263d !important}
 .title{color:#ffffff !important}
 .words{color:#dbe6f3 !important}
 .foot{color:#b9cbe1 !important}
 .foot a{color:#8fc4f5 !important}
}
[data-ogsb] .ground{background-color:#0a1626 !important}
[data-ogsb] .card{background-color:#13263d !important}
[data-ogsc] .title{color:#ffffff !important}
[data-ogsc] .words{color:#dbe6f3 !important}
[data-ogsc] .foot{color:#b9cbe1 !important}
[data-ogsc] .foot a{color:#8fc4f5 !important}
</style>
</head>
<body class="ground" style="margin:0;padding:0;background-color:#f5f7fa;">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(choices(own, 'preview')[0])}${'&#8199;&#847; '.repeat(60)}</div>
<table role="presentation" class="ground" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f5f7fa" style="background-color:#f5f7fa;">
<tr><td align="center" style="padding:0;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;margin:0 auto;word-break:break-word;">
${draft ? `<tr><td align="center" bgcolor="#ffd54a" style="background-color:#ffd54a;padding:12px 16px;font-family:${BODY};font-size:16px;line-height:22px;font-weight:bold;color:#0c2340;">${DRAFT}</td></tr>\n` : ''}<tr><td align="center" style="padding:20px 16px;">
<img src="{{IMAGE_ADDRESS}}/logo.png" width="236" alt="${words(all.company)}" class="title" style="display:block;width:236px;max-width:100%;height:auto;margin:0 auto;font-family:${HEAD};font-size:18px;line-height:24px;font-weight:bold;color:#002d61;">
</td></tr>
<tr><td align="center" bgcolor="#002d61" style="background-color:#002d61;padding:0;">
<a href="${link}" style="display:block;color:#ffffff;text-decoration:none;"><picture>${still ? '' : '<source media="(prefers-reduced-motion:reduce)" srcset="{{IMAGE_ADDRESS}}/gift.jpg">'}<img src="{{IMAGE_ADDRESS}}/${still ? 'gift.jpg' : 'gift.gif'}" width="600" alt="${alt}" style="display:block;width:100%;max-width:600px;height:auto;font-family:${BODY};font-size:18px;line-height:26px;color:#ffffff;background-color:#002d61;text-align:center;"></picture></a>
</td></tr>
<tr><td class="side" align="center" bgcolor="#002d61" style="background-color:#002d61;padding:16px 40px 36px;">
<h1 class="h1" style="margin:0;padding:0 40px;text-wrap:balance;font-family:${HEAD};font-size:34px;line-height:1.2;font-weight:700;color:#ffffff;">${heading}</h1>
<p style="margin:10px 0 0;font-family:${HEAD};font-size:22px;line-height:1.35;font-weight:700;color:#8dc640;">${words(ok.line)}</p>
<p style="margin:14px 0 26px;font-family:${BODY};font-size:17px;line-height:1.5;color:#dbe6f3;">${words(own.text)}</p>
<!--[if mso]>
<v:roundrect href="${link}" style="height:56px;v-text-anchor:middle;width:300px;" arcsize="20%" stroke="f" fillcolor="#8dc640"><w:anchorlock xmlns:w="urn:schemas-microsoft-com:office:word"/><center style="color:#002d61;font-family:Arial,sans-serif;font-size:18px;font-weight:bold;">${words(ok.button)}</center></v:roundrect>
<![endif]-->
<!--[if !mso]><!-->
<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:300px;margin:0 auto;"><tr><td align="center" bgcolor="#8dc640" style="background-color:#8dc640;border-radius:12px;">
<a class="button" href="${link}" style="display:block;padding:16px 20px;border-radius:12px;font-family:${HEAD};font-size:18px;line-height:24px;font-weight:700;color:#002d61;text-decoration:none;text-align:center;">${words(ok.button)}</a>
</td></tr></table>
<!--<![endif]-->
</td></tr>
<tr><td class="card side" align="center" bgcolor="#ffffff" style="background-color:#ffffff;border-top:6px solid #8dc640;padding:28px 40px 30px;">
<p class="words" style="margin:0;font-family:${BODY};font-size:16px;line-height:1.5;color:#0c2340;">${words(all.offer_label)}</p>
<h2 class="title h2" style="margin:4px 0 0;text-wrap:balance;font-family:${HEAD};font-size:26px;line-height:1.25;font-weight:700;color:#002d61;">${words(ok.offer)}</h2>
<p class="words" style="margin:10px 0 0;font-family:${BODY};font-size:16px;line-height:1.5;color:#0c2340;">${words(all.offer_ends)}</p>
<p class="words" style="margin:10px 0 0;font-family:${BODY};font-size:16px;line-height:1.5;color:#0c2340;">${words(all.next_step)}</p>
</td></tr>
<tr><td class="foot side" align="center" style="padding:24px 40px 32px;font-family:${BODY};font-size:14px;line-height:1.6;color:#44566c;">
${words(all.advertisement)}<br>
${words(all.company)}<br>
{{POSTAL_ADDRESS}}<br>
${all.license_line?.trim() ? words(all.license_line) + '<br>\n' : ''}<a href="{{UNSUBSCRIBE_LINK}}" style="${footLink}">${words(all.unsubscribe)}</a>${copy.settings.privacy_link === 'yes' ? ` <a href="{{PRIVACY_LINK}}" style="${footLink}">${words(all.privacy)}</a>` : ''}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>
`;
}

export function text(copy, name, draft) {
  const own = copy[name], all = copy.both_emails, ok = copy.approved;
  const block = (...rows) => rows.filter(Boolean).join('\n');
  return [
    draft && `*** ${DRAFT} ***`,
    unmark(all.company),
    block(name === 'reminder_email' ? unmark(own.heading) : ok.heading, ok.line),
    unmark(own.text),
    `${ok.button}:\n${LINK}`,
    block(unmark(all.offer_label) + ':', ok.offer, unmark(all.offer_ends)),
    unmark(all.next_step),
    '--',
    block(unmark(all.advertisement), unmark(all.company), '{{POSTAL_ADDRESS}}', unmark(all.license_line || '')),
    block(`${unmark(all.unsubscribe)}: {{UNSUBSCRIBE_LINK}}`, copy.settings.privacy_link === 'yes' && `${unmark(all.privacy)}: {{PRIVACY_LINK}}`)
  ].filter(Boolean).join('\n\n') + '\n';
}

function subjects(copy, draft) {
  const list = (part, kind) => choices(copy[part], kind).map((t, i) => `  ${i + 1}. ${t}`).join('\n');
  return `${draft ? `*** ${DRAFT} ***\n\n` : ''}Copy one subject line into your email platform. The email already carries the first preview line.\n\n` +
    Object.entries(EMAILS).map(([part, file]) => `${file.toUpperCase()} EMAIL\nSubject:\n${list(part, 'subject')}\nPreview text:\n${list(part, 'preview')}\n`).join('\n') +
    `\nUSPS INFORMED DELIVERY\nPicture: images/informed-delivery.jpg\nTarget URL: ${USPS_LINK}\n`;
}

// Every file of one version, as { name: content }. Throws, and gives nothing, when it may not be made.
export function build(copy, { final = false } = {}) {
  const wrong = problems(copy);
  if (wrong.length) throw new Error(`Nothing was made. Fix these lines in copy.json first:\n  ${wrong.join('\n  ')}`);
  const marked = markedLines(copy);
  if (final && marked.length) throw new Error(`The final version was NOT made. ${marked.length} lines in copy.json are not approved yet:\n  ${marked.join('\n  ')}`);
  const files = { 'subject-lines.txt': subjects(copy, !final) };
  for (const [part, file] of Object.entries(EMAILS)) {
    files[`${file}.html`] = html(copy, part, !final);
    files[`${file}.txt`] = text(copy, part, !final);
  }
  return files;
}

export function write(files, folder) {
  mkdirSync(join(folder, 'images'), { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content);
  for (const f of ['gift.gif', 'gift.jpg', 'logo.png', 'informed-delivery.jpg']) copyFileSync(join(HERE, 'images', f), join(folder, 'images', f));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const final = process.argv.includes('--final');
  try {
    const files = build(loadCopy(), { final });
    // the draft shows its pictures from the folder beside it, so it can be opened straight away
    if (!final) for (const f of Object.keys(files)) if (f.endsWith('.html')) files[f] = files[f].replaceAll('{{IMAGE_ADDRESS}}', 'images');
    write(files, join(HERE, final ? 'final' : 'preview'));
    console.log(`Made email/${final ? 'final' : 'preview'}: ${Object.keys(files).join(', ')}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
