import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node-tools/")("playwright");
const D = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
for (const id of (process.argv[3] || "A,B,C,D,E").split(",")) {
  await p.goto(`file://${D}/${id}.html`);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${D}/home-${id}.png` });
}
await b.close();
