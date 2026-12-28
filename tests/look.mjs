// Takes pictures of the page for a person to look at: node tests/look.mjs [folder]
import fs from 'node:fs';
import { visit, openBox, answer, earn, finish, PHONES } from './site.mjs';
const out = process.argv[2] || new URL('./shots', import.meta.url).pathname; fs.mkdirSync(out, { recursive: true });
await Promise.all(Object.keys(PHONES).map(async phone => {
  const { page, close } = await visit({ phone }), shot = n => page.screenshot({ path: `${out}/${phone}-${n}.png` });
  await page.waitForTimeout(800); await shot('1-gift');
  await openBox(page); await page.waitForTimeout(1500); await shot('2-question');
  await answer(page, 'drafts'); await page.waitForTimeout(900); await shot('3-first');
  await earn(page, 'seal'); await page.waitForTimeout(700); await shot('4-key1');
  await earn(page, 'lock'); await page.waitForTimeout(700); await shot('5-key2');
  await earn(page, 'grid'); await page.waitForTimeout(700); await shot('6-key3');
  await page.waitForTimeout(3100); await shot('7-unlock');
  await page.waitForSelector('#reward:visible'); await page.waitForTimeout(1500); await shot('8-offer');
  await close();
}));
await finish();
