import assert from "node:assert/strict";
import { test } from "node:test";
import { doorProgress, doorSvg } from "../src/features/open-guide/door.ts";

test("引導頁大門：先停一下再打開，開到底就停在全開", () => {
  assert.equal(doorProgress(0), 0);
  assert.equal(doorProgress(0.9), 0);
  assert.ok(doorProgress(1.6) > 0.5 && doorProgress(1.6) < 1);
  assert.equal(doorProgress(9), 1);
});

test("引導頁大門：關著時兩扇門在正中間合起來，全開時中間淨空", () => {
  const xs = (open: number) => [...doorSvg(open, "#111111", "#222222", "#333333").matchAll(/(?:M|L)(-?[\d.]+) /g)].map((m) => Number(m[1]));
  assert.ok(xs(0).includes(180), "關門時門縫在正中間");
  assert.ok(xs(1).every((x) => x <= 121 || x >= 239), "開門後門板都在門框兩側");
});
