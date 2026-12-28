/** 通行證存成一張圖（網頁版）：給想印出來、想放在手機相簿的人。條碼永久有效，所以圖可以一直用。 */
import { light as paper } from "@kit/theme"; // 印在白紙上的，深色模式也用淺色的顏色
import { flashText, saveMade } from "@kit/ui";
import type { PassFace } from "./page.tsx";

const W = 1080;
const H = 1500;
const FONT = (px: number, bold = false): string => `${bold ? 700 : 400} ${px}px system-ui, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;

export async function passPicture(p: PassFace): Promise<boolean> {
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const g = canvas.getContext("2d");
  if (!g || !(p.code || p.photo)) return false;
  const [qr, photo, own] = await Promise.all([import("qrcode-generator").then((m) => m.default), p.avatar ? load(p.avatar) : null, p.photo ? load(p.photo) : null]);
  g.fillStyle = paper.surface;
  g.fillRect(0, 0, W, H);
  g.fillStyle = paper.navBar;
  g.fillRect(0, 0, W, 150);
  g.fillStyle = paper.navPill;
  g.fillRect(0, 150, W, 12);
  g.textBaseline = "middle";
  line(g, `寰宇行動大學・${p.title}`, 60, 76, FONT(48, true), paper.navText, W - 320);
  g.textAlign = "right";
  line(g, p.kindLabel, W - 60, 78, FONT(36), paper.navText, 240);
  g.textAlign = "left";
  face(g, photo, p.name);
  line(g, p.name, 330, 270, FONT(76, true), paper.text, W - 390);
  line(g, p.rankName ?? "", 330, 350, FONT(44, true), paper.accentText, W - 390);
  line(g, [p.system, p.center].filter(Boolean).join("・"), 330, 412, FONT(38), paper.textMuted, W - 390);
  if (own) {
    // 自己上傳的原圖：照比例放進 720 見方，不重畫
    const k = 720 / Math.max(own.naturalWidth, own.naturalHeight);
    g.imageSmoothingQuality = "high";
    g.drawImage(own, (W - own.naturalWidth * k) / 2, 530 + (720 - own.naturalHeight * k) / 2, own.naturalWidth * k, own.naturalHeight * k);
  } else if (p.code) code(g, qr, p.code);
  else return false;
  g.textAlign = "center";
  if (p.no) line(g, p.no, W / 2, 1330, FONT(56, true), paper.text, W - 120);
  line(g, p.tip, W / 2, 1420, FONT(34), paper.textMuted, W - 120);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  if (!blob) return flashText("這個瀏覽器不能存圖片，請直接截圖", "bad"), false;
  return saveMade(blob, `${p.name}的條碼.png`);
}
function line(g: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string, max: number): void {
  g.font = font;
  g.fillStyle = color;
  g.fillText(text, x, y, max);
}
/** 大頭照；拿不到就畫名字的第一個字。 */
function face(g: CanvasRenderingContext2D, photo: HTMLImageElement | null, name: string): void {
  const r = 110;
  const [x, y] = [60 + r, 230 + r];
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = paper.accentSoft;
  g.fill();
  g.clip();
  if (photo) {
    const side = Math.min(photo.naturalWidth, photo.naturalHeight);
    g.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, x - r, y - r, r * 2, r * 2);
  } else {
    g.textAlign = "center";
    line(g, [...name.replace(/[（(]/g, "")][0] ?? "", x, y + 6, FONT(100, true), paper.accentText, r * 2);
    g.textAlign = "left";
  }
  g.restore();
}
function code(g: CanvasRenderingContext2D, qr: (type: 0, level: "M") => { addData: (s: string) => void; make: () => void; getModuleCount: () => number; isDark: (y: number, x: number) => boolean }, text: string): void {
  const q = qr(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  // 每一格都是整數大小，邊邊才不會糊
  const cell = Math.floor(720 / n);
  const left = Math.round((W - cell * n) / 2);
  g.fillStyle = "black";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(left + x * cell, 530 + y * cell, cell, cell);
}
/** 大頭照在會員中心的網域，要說明是來拿圖的才能畫上去；拿不到就算了。 */
const load = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((ok) => {
    const img = Object.assign(new Image(), { crossOrigin: "anonymous", onload: () => ok(img), onerror: () => ok(null) });
    setTimeout(() => ok(null), 6000);
    img.src = src;
  });
