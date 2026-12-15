// Records the signature move (sheet rises, the chosen route is inked start to end) to shots/motion-route-ink.webm.
import { chromium } from '@playwright/test';
import { renameSync, rmSync, mkdirSync } from 'node:fs';
const dir = 'docs/design/directions/a-papel/shots/_rec';
mkdirSync(dir, { recursive: true });
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, recordVideo: { dir, size: { width: 390, height: 844 } } });
// Warm the tiles in a first page so the recorded page shows the move, not loading.
const warm = await ctx.newPage();
await warm.goto('http://127.0.0.1:3101/docs/design/lab/index.html?d=a-papel&s=route');
await warm.waitForTimeout(5000);
await warm.close();
const p = await ctx.newPage();
await p.goto('http://127.0.0.1:3101/docs/design/lab/index.html?d=a-papel&s=route&motion');
await p.waitForTimeout(4500);
const v = p.video();
await ctx.close();
renameSync(await v.path(), 'docs/design/directions/a-papel/shots/motion-route-ink.webm');
rmSync(dir, { recursive: true, force: true });
await b.close();
