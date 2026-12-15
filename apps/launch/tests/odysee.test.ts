import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyUrl } from "../src/link-rules.ts";
import { isOdyseeStream, lbryUrlOf, resolveOdysee, setOdyseeFetch } from "../src/odysee.ts";

const C = "03625ab57c5450b99fe9f1c1273e6eff5a4f2fc2";
const STREAM = `https://player.odycdn.com/v6/streams/${C}/88f517.mp4`;

test("Odysee 網址：辨識成 Odysee 類型、轉成 lbry 網址", () => {
  assert.equal(classifyUrl(new URL(`https://odysee.com/$/download/x/${C}`)), "odysee");
  assert.equal(classifyUrl(new URL(STREAM)), "odysee");
  assert.equal(lbryUrlOf(`https://odysee.com/$/download/%E5%8F%B0%E4%B8%AD/${C}`), `lbry://台中#${C}`);
  assert.equal(lbryUrlOf("https://odysee.com/@yukidu:8/abc:0"), "lbry://@yukidu#8/abc#0");
  assert.equal(lbryUrlOf(C), `lbry://x#${C}`);
  assert.equal(lbryUrlOf(STREAM), `lbry://x#${C}`);
  assert.equal(lbryUrlOf("https://example.com/abc"), null);
  assert.equal(isOdyseeStream(STREAM), true);
  assert.equal(isOdyseeStream(`${STREAM}?download=true`), false);
  assert.equal(isOdyseeStream("https://evil.com/v6/streams/x.mp4"), false);
});

test("Odysee 查詢：取得固定播放網址、標題、長度；查不到回 null", async () => {
  setOdyseeFetch(async (url, init) => {
    const body = JSON.parse(String(init?.body));
    if (url.includes("m=resolve")) return Response.json({ result: { [body.params.urls[0]]: { claim_id: C, name: "abc", value: { title: "台中場", video: { duration: 10866 }, source: { media_type: "video/mp4" } } } } });
    return Response.json({ result: { streaming_url: STREAM } });
  });
  const info = await resolveOdysee(`https://odysee.com/$/download/abc/${C}`);
  assert.deepEqual(info && { s: info.streamUrl, t: info.title, d: info.durationSec }, { s: STREAM, t: "台中場", d: 10866 });
  setOdyseeFetch(async () => Response.json({ result: { "lbry://x": { error: { name: "not_found" } } } }));
  assert.equal(await resolveOdysee(`https://odysee.com/abc:${"1".repeat(3)}`), null);
});
