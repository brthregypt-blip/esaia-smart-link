import { chromium } from 'playwright';
import fs from 'fs';

const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = process.env.OUT || '/tmp/shots';
fs.mkdirSync(OUT, { recursive: true });

const sections = [
  ['overview', '/admin/overview'],
  ['clients', '/admin/clients'],
  ['qr', '/admin/qr'],
  ['pages', '/admin/pages'],
  ['links', '/admin/links'],
  ['cards', '/admin/cards'],
  ['menus', '/admin/menus'],
  ['templates', '/admin/templates'],
  ['media', '/admin/media'],
  ['analytics', '/admin/analytics'],
  ['domains', '/admin/domains'],
  ['import', '/admin/import'],
  ['audit', '/admin/audit'],
  ['whitelabel', '/admin/settings/white-label'],
  ['export', '/admin/settings/export'],
  ['settings', '/admin/settings'],
];

const browser = await chromium.launch();
const results = [];

async function run(label, viewport, list) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
  for (const [name, path] of list) {
    errors.length = 0;
    try {
      await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 20000 });
    } catch (e) { errors.push('GOTO ' + String(e).slice(0, 120)); }
    await page.waitForTimeout(1200);
    const txt = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
    await page.screenshot({ path: `${OUT}/${label}-${name}.png`, fullPage: false });
    results.push({ label, name, path, text: txt, errors: [...errors] });
  }
  await ctx.close();
}

await run('desk', { width: 1440, height: 900 }, sections);
await run('mob', { width: 390, height: 844 }, [sections[0], sections[1], sections[2], sections[3], sections[8]]);

// public routes
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
for (const [name, path] of [['public-page', '/p/hub-welcome'], ['go-link', '/go/insta-bio'], ['qr-redirect', '/q/hub-wifi']]) {
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 150)); });
  try { await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 20000 }); } catch (e) { errs.push('GOTO ' + String(e).slice(0, 100)); }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/mob-${name}.png` });
  results.push({ label: 'mob', name, path, url: page.url(), text: (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200), errors: errs });
}
await ctx.close();
await browser.close();
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(results, null, 1));
for (const r of results) console.log(`${r.label}/${r.name} :: ${r.text.slice(0, 90)} :: ERR=${r.errors.length ? r.errors.slice(0, 2).join(' | ') : '-'}`);
