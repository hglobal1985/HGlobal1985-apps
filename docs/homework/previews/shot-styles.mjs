import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node-tools/")("playwright");
const D = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1140, height: 900 }, deviceScaleFactor: 1.5 });
for (const id of (process.argv[3] || "wc,clay,pc,br,nl").split(",")) {
  await p.goto(`file://${D}/${id}.html`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${D}/style-${id}.png`, fullPage: true });
}
await b.close();
