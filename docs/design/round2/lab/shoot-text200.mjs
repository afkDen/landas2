// 200% text shots: the round 2 shell at double root size (icons, tiles and shell geometry are rem). Run with the lab dev server on 3101.
import { chromium } from 'playwright';
const b = await chromium.launch(); 
for (const [s, w, h] of [['station', 390, 844], ['home', 390, 844], ['station', 1440, 900]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(`http://localhost:3101/docs/design/round2/lab/?s=${s}&theme=light`);
  await p.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await p.waitForSelector('[data-ready]', { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `docs/design/round2/after/${s}-text200-light-${w > 1000 ? 'desktop' : 'phone'}.jpg`, quality: 78 });
  await p.close();
}
await b.close();
