/**
 * 新版的總檢查：npm run check:new
 *   npm run check:new -- 規矩        只跑下面自己寫的規矩（兩秒）
 *   npm run check:new -- app kit     只跑名字裡有這些字的
 * 型別、測試、語法檢查同時跑；最後再看「規矩」（scripts/rules-new.mjs）：寫死色碼、自己接返回鍵、跳出瀏覽器的詢問視窗…
 */
import { spawn } from "node:child_process";
import { cpus } from "node:os";
import { fileURLToPath } from "node:url";
import { checkRules } from "./rules-new.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const PLACES = ["packages/shared", "packages/member-kit", "packages/kit", "packages/skins", "packages/devkit", "apps/learn", "apps/id", "apps/guard", "apps/app"];
const NEW = ["apps/learn", "apps/id", "apps/guard", "apps/app", "apps/nas", "packages/shared", "packages/member-kit", "packages/kit", "packages/skins", "packages/devkit", "tools", "scripts/check-new.mjs", "scripts/rules-new.mjs", "scripts/rules-paint.mjs"];
const only = process.argv.slice(2);
const wanted = (name) => !only.length || only.some((w) => name.includes(w));
const steps = [
  ...PLACES.flatMap((p) => [
    { name: `${p} 型別`, cmd: `npm run -s typecheck -w ./${p}` },
    { name: `${p} 測試`, cmd: `npm run -s test -w ./${p}` },
  ]),
  { name: "apps/nas 測試", cmd: 'node --test "apps/nas/tests/*.test.mjs"' },
  { name: "語法檢查", cmd: `npx eslint ${NEW.join(" ")}` },
].filter((s) => wanted(s.name));

const run = ({ name, cmd }) =>
  new Promise((done) => {
    const from = Date.now();
    let out = "";
    const p = spawn(cmd, { cwd: root, shell: true, env: { ...process.env, CI: "1" } });
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => done({ name, code, out, sec: Math.round((Date.now() - from) / 1000) }));
  });
/** 測試只看沒過的那幾項（每一項的名字、原因、在哪一行），不要印出幾百行「通過」和程式自己印的字。 */
const useful = (out) => {
  const all = out.split("\n");
  const failed = all.flatMap((l, i) => {
    if (!/^\s*not ok \d+/.test(l)) return [];
    const end = all.findIndex((x, j) => j > i && /^\s*\.\.\.$/.test(x));
    return [...all.slice(i, Math.min(end < 0 ? i + 40 : end, i + 40)), ""];
  });
  if (failed.length) return failed.slice(0, 200).join("\n");
  const lines = all.filter((l) => !/^\s*(ok \d+|# |duration_ms|type: |---|\.\.\.|TAP version|1\.\.\d+)/.test(l) && l.trim());
  return lines.slice(-70).join("\n");
};

let bad = 0;
if (wanted("規矩")) {
  const { errors, notes } = await checkRules(root);
  for (const n of notes) console.log(`   ${n}`);
  console.log(errors.length ? `❌ 規矩：${errors.length} 個地方要改` : "✅ 規矩");
  for (const e of errors.slice(0, 80)) console.log(`   ${e}`);
  if (errors.length) bad++;
}
const failed = [];
const queue = [...steps];
await Promise.all(
  Array.from({ length: Math.max(1, Math.min(3, cpus().length - 1)) }, async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      const r = await run(s);
      console.log(`${r.code === 0 ? "✅" : "❌"} ${r.name}（${r.sec} 秒）`);
      if (r.code !== 0) failed.push(r);
    }
  }),
);
for (const r of failed) console.log(`\n===== 沒過：${r.name}\n${useful(r.out)}`);
bad += failed.length;
console.log(bad ? `\n有 ${bad} 項沒過，修好再合併` : "\n全部通過");
process.exit(bad ? 1 : 0);
