import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanDeviceRaw, describeDevice, deviceKey, type DeviceRaw } from "../src/contract.ts";

const raw = (o: Partial<DeviceRaw>): DeviceRaw => ({ ua: "", w: 393, h: 852, dpr: 3, viewport: "393x760", standalone: false, model: "", osVer: "", touch: true, lang: "zh-TW", net: "4g", memory: 0, app: "abc", ...o });

test("裝置登記：iPhone 看得出系統版本、可能型號、是不是主畫面 App", () => {
  const ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
  const app = describeDevice(raw({ ua, standalone: true }));
  assert.equal(app.os, "iOS 27.2");
  assert.match(app.model, /iPhone 14 Pro／15/);
  assert.match(app.browser, /^主畫面 App/);
  assert.equal(app.screen, "1179×2556（393×852，3 倍）");
  const chrome = describeDevice(raw({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_5_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.8154.57 Mobile/15E148 Safari/604.1" }));
  assert.equal(chrome.os, "iOS 26.5.2");
  assert.equal(chrome.browser, "Chrome（iPhone 版） 159.0");
  assert.notEqual(deviceKey(app), deviceKey(chrome));
});

test("裝置登記：安卓用瀏覽器提供的真正型號；版本更新算同一種裝置", () => {
  const at = (v: string) => describeDevice(raw({ ua: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} Mobile Safari/537.36`, model: "SM-S938B", osVer: "16.0.0" }));
  assert.equal(at("159.0.0.0").model, "SM-S938B");
  assert.equal(at("159.0.0.0").os, "Android 16");
  assert.equal(deviceKey(at("159.0.0.0")), deviceKey(at("160.0.0.0")));
});

test("裝置登記：只收認得的欄位、限制長度", () => {
  assert.equal(cleanDeviceRaw(null), null);
  assert.equal(cleanDeviceRaw({ w: 1 }), null);
  const c = cleanDeviceRaw({ ua: "x".repeat(999), token: "secret", dpr: "3" })!;
  assert.equal(c.ua.length, 300);
  assert.equal("token" in c, false);
  assert.equal(c.dpr, 1);
});
