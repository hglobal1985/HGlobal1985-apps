/**
 * 自己做示範用的影片和封面（不放進程式庫；第一次開示範伺服器時產生，約 20 秒）。
 * 全部用 ffmpeg 畫：漸層底、色塊、標題、走動的秒數（看得出有沒有從對的地方開始、有沒有重播）、輕輕的三個音。
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { COVERS } from "./data.ts";

export const MEDIA = fileURLToPath(new URL("./.media/", import.meta.url));
/** 正在畫的那一份：先畫在自己的資料夾，全部好了才換名字，兩個測試同時開也不會互相蓋到。 */
const MAKING = `${MEDIA.replace(/\/$/, "")}-${process.pid}`;
const FONT = ["/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc", "/System/Library/Fonts/PingFang.ttc"].find(existsSync);
const ff = (...a) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a], { stdio: ["ignore", "inherit", "inherit"] });
const txt = (s) => s.replace(/[\\':%,]/g, (c) => `\\${c}`);
const words = (t, size, y, extra = "") => `drawtext=${FONT ? `fontfile=${FONT}:` : ""}text='${txt(t)}':fontsize=${size}:fontcolor=white:x=(w-text_w)/2:y=${y}:shadowcolor=black@.5:shadowx=2:shadowy=3${extra}`;
const back = ([a, b], w, h, sec) => `gradients=s=${w}x${h}:c0=${a}:c1=${b}:x0=0:y0=0:x1=${w}:y1=${h}:speed=0.01:d=${sec}:r=25`;
const deco = (w, h) => `drawbox=x=${w * 0.08}:y=${h * 0.14}:w=${w * 0.2}:h=${w * 0.2}:color=white@.16:t=fill,drawbox=x=${w * 0.74}:y=${h * 0.62}:w=${w * 0.17}:h=${w * 0.17}:color=black@.16:t=fill`;

function cover(c) {
  const [w, h] = c.size;
  const png = join(MAKING, `${c.id}.png`);
  ff("-f", "lavfi", "-i", back(c.color, w, h, 1), "-frames:v", "1", "-vf", `${deco(w, h)},${words(c.title, Math.round(w / 13), "h*0.42")},${words(c.sub, Math.round(w / 26), "h*0.6")}`, png);
  // 寬 540：第一支要一秒內看到，封面不用做到最細（馬上就換成影片）。加一點雜點，檔案大小才像真的照片（約 20～25 KB），量速度才準。
  ff("-i", png, "-vf", `scale=${Math.min(w, 540)}:-2,noise=alls=${w > h ? 7 : 6}`, "-c:v", "libwebp", "-quality", "70", join(MAKING, `${c.id}.webp`));
  ff("-i", png, "-vf", w > h ? "scale=16:9" : "scale=9:16", "-c:v", "libwebp", "-quality", "40", join(MAKING, `${c.id}.tiny.webp`));
}
function movie(c, sec) {
  const [w, h] = c.size;
  const walk = `drawbox=x='mod(t*${w / 6},${w})':y=${h * 0.78}:w=${w * 0.06}:h=${w * 0.06}:color=yellow@.9:t=fill`;
  const clock = words("%{eif\\:t\\:d} 秒", Math.round(w / 9), "h*0.24").replace(txt("%{eif\\:t\\:d} 秒"), "%{eif\\:t\\:d} 秒");
  const vf = `${deco(w, h)},${words(c.title, Math.round(w / 13), "h*0.42")},${words(c.sub, Math.round(w / 26), "h*0.6")},${walk},${clock},format=yuv420p`;
  const tune = `sine=f=392:d=${sec}[a];sine=f=494:d=${sec}[b];sine=f=587:d=${sec}[c];[a][b][c]amix=3,tremolo=f=2:d=0.7,volume=0.35`;
  return ["-f", "lavfi", "-i", back(c.color, w, h, sec), "-filter_complex", `[0:v]${vf}[v];${tune}[s]`, "-map", "[v]", "-map", "[s]", "-t", String(sec), "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main", "-g", "25", "-c:a", "aac", "-b:a", "64k", "-ac", "2"];
}
export function makeMedia() {
  if (existsSync(join(MEDIA, "done"))) return MEDIA;
  mkdirSync(join(MAKING, "hls"), { recursive: true });
  console.log("第一次使用：正在畫示範影片和封面，約 20 秒…");
  COVERS.forEach(cover);
  for (const c of COVERS.filter((x) => x.movie)) {
    const args = movie(c, c.movie);
    if (c.hls) ff(...args, "-b:v", "500k", "-maxrate", "600k", "-bufsize", "600k", "-f", "hls", "-hls_time", "2", "-hls_playlist_type", "vod", "-hls_segment_filename", join(MAKING, "hls", `${c.id}-%02d.ts`), join(MAKING, "hls", `${c.id}.m3u8`));
    else ff(...args, "-b:v", "600k", "-maxrate", "700k", "-bufsize", "700k", "-movflags", "+faststart", join(MAKING, `${c.id}.mp4`));
  }
  execFileSync("touch", [join(MAKING, "done")]);
  if (existsSync(join(MEDIA, "done"))) rmSync(MAKING, { recursive: true });
  else {
    rmSync(MEDIA, { recursive: true, force: true });
    renameSync(MAKING, MEDIA);
  }
  return MEDIA;
}
export const tinyOf = (id) => `data:image/webp;base64,${readFileSync(join(MEDIA, `${id}.tiny.webp`)).toString("base64")}`;
if (process.argv[1] === fileURLToPath(import.meta.url)) makeMedia();
