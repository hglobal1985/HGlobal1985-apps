/** 舊會員網頁的網址：每一個都要轉到行動大學真的有的頁；給程式讀的網址不可以被轉走。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { SITES } from "../../../packages/shared/src/sites.ts";
import { world } from "./world.ts";

test("舊網頁網址打得開，轉到對的頁", async () => {
  const w = await world();
  const to = async (path: string) => {
    const r = await w.open(path, { redirect: "manual" });
    assert.equal(r.status, 302, path);
    return r.headers.get("location")!.replace(SITES.learn, "");
  };
  const want: [string, string][] = [
    ["/", "/me"], ["/my", "/me"], ["/my/", "/me"], ["/my/edit", "/me/settings/profile"], ["/my/TW1000007-1", "/TW1000007-1"], ["/my/1000007/edit", "/me/settings/profile"], ["/TW1000007-1", "/TW1000007-1"], ["/1000007", "/TW1000007"],
    ["/notifications", "/chat?tab=notices"], ["/apps", "/me/apps"], ["/admin", "/admin"], ["/admin/members/abc", "/admin"], ["/privacy", "/privacy"], ["/privacy/amway", "/privacy#member-center"], ["/delete-account", "/me/settings/account"],
  ];
  for (const [from, there] of want) assert.equal(await to(from), there, from);
});
test("給程式讀的、登入的網址不會被轉走；不認得的還是找不到；不會轉去別的網站", async () => {
  const w = await world();
  for (const p of ["/.well-known/openid-configuration", "/oauth/jwks", "/version", "/login", "/handoff/homework"]) assert.equal((await w.open(p)).status, 200, p);
  for (const p of ["/badges/none.png", "/avatar/nobody", "/v1/nothing", "/robots.txt", "/hello", "//evil.example", "/my/https://evil.example"]) assert.ok((await w.open(p, { redirect: "manual" })).status >= 400, p);
});
