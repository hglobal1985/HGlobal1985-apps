// 容器實測（npm run test:container -w @learn/convert；部署時會自動先跑）：真的把映像建起來、轉檔、再下關機指令。要先開著 Docker。
// 杜杜龍 2026-12-24：關機訊號以前被忽略，閒置照樣一直計費。這裡確認「閒置中」和「轉檔中」收到關機指令都會在 10 秒內自己結束。
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const LIMIT = 10; // 秒
const cwd = new URL("..", import.meta.url).pathname;
const image = process.argv[2] ?? "learn-convert-test:check"; // 指定映像名稱＝不重建，直接測那一個
const docker = (...a) => execFileSync("docker", a, { encoding: "utf8", cwd }).trim();
const name = `convert-check-${process.pid}`;
const port = 18000 + (process.pid % 1000);
const base = `http://127.0.0.1:${port}`;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const bad = [];
const check = (ok, text) => {
  console.log(`${ok ? "✓" : "✗"} ${text}`);
  if (!ok) bad.push(text);
};

const rtf = (pages) => Buffer.from(`{\\rtf1\\ansi{\\fonttbl{\\f0 Noto Sans CJK TC;}}\\f0\\fs48 ${Array.from({ length: pages }, (_, i) => `Page ${i + 1} \\u23536?\\u23431?\\u34892?\\u21205?\\u22823?\\u23416?\\par ${"abc def \\par ".repeat(12)}`).join("\\page ")}}`);
const wav = () => {
  const n = 16000 * 3;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 6) * 9000), 44 + i * 2);
  return b;
};
const post = async (path, body) => {
  const r = await fetch(base + path, { method: "POST", body });
  const out = Buffer.from(await r.arrayBuffer());
  return { status: r.status, pages: r.headers.get("x-pages"), out, sha: createHash("sha1").update(out).digest("hex").slice(0, 10) };
};
const start = async () => {
  docker("run", "-d", "--platform", "linux/amd64", "--name", name, "-p", `${port}:8080`, image);
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/health`).then((r) => r.ok).catch(() => false)) return;
    await wait(200);
  }
  throw Error("容器開不起來");
};
/** 下關機指令，回傳花了幾秒、結束代碼（137＝被強制關閉）。 */
const stop = () => {
  const t = Date.now();
  docker("stop", "-t", "20", name);
  const sec = (Date.now() - t) / 1000;
  const code = docker("inspect", "-f", "{{.State.ExitCode}}", name);
  docker("rm", name);
  return { sec, code };
};

try {
  if (!process.argv[2]) execFileSync("docker", ["build", "--platform", "linux/amd64", "-q", "-t", image, "."], { cwd, stdio: "inherit" });
  await start();
  const cover = await post("/cover?ext=rtf", rtf(3));
  check(cover.status === 200 && cover.pages === "3" && cover.out[0] === 0xff && cover.out[1] === 0xd8, `文件轉第一頁封面（共 ${cover.pages} 頁，內容 ${cover.sha}）`);
  const text = await post("/text?ext=rtf", rtf(3));
  const j = JSON.parse(text.out.toString() || "{}");
  check(text.status === 200 && j.pages === 3 && /寰宇行動大學/.test(j.items[1].text), `讀出每一頁的文字（內容 ${text.sha}）`);
  const audio = await post("/audio?ext=wav", wav());
  check(audio.status === 200 && audio.out.length > 5000, `只抽聲音成 MP3（內容 ${audio.sha}）`);
  const small = await post("/audio?ext=wav&to=small", wav());
  check(small.status === 200 && small.out.subarray(4, 8).toString() === "ftyp" && small.out.includes("mp4a"), `壓成小的 M4A（${small.out.length} 位元組）`);
  check((await post("/cover?ext=exe", rtf(1))).status === 400, "不支援的格式照樣擋下");
  const idle = stop();
  check(idle.sec < LIMIT && idle.code === "0", `閒置中收到關機指令：${idle.sec.toFixed(1)} 秒結束，結束代碼 ${idle.code}`);

  await start();
  const job = post("/cover?ext=rtf", rtf(6000)).catch(() => ({ status: 0 }));
  let busy = false;
  for (let i = 0; i < 100 && !busy; i++) {
    await wait(100);
    busy = spawnSync("docker", ["exec", name, "sh", "-c", "grep -l soffice.bin /proc/[0-9]*/comm"], { encoding: "utf8" }).stdout.includes("/proc/");
  }
  await wait(500);
  const mid = stop();
  const res = await job;
  check(busy, "LibreOffice 正在轉一份很長的文件");
  check(mid.sec < LIMIT && mid.code === "0", `轉檔中收到關機指令（例如更新版本）：${mid.sec.toFixed(1)} 秒結束，結束代碼 ${mid.code}`);
  check(res.status === 503 || res.status === 0, `沒轉完的那份不會回錯的結果（${res.status || "連線中斷"}）`);

  await start();
  check((await post("/cover?ext=rtf", rtf(3))).sha === cover.sha, "關機後重新開機，轉出來的結果一模一樣");
  stop();
} finally {
  spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" });
}
if (bad.length) {
  console.error(`容器實測沒過：${bad.length} 項`);
  process.exit(1);
}
console.log("容器實測全部通過");
