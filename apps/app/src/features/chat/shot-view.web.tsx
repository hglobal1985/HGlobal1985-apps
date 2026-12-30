/** 截好的圖（網頁版），長相照 LINE：黑底、左上角返回和 1/1、右下角彩色圈的筆、最下面左邊分享、右邊下載。 */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { View } from "react-native";
import { useLayer } from "@kit/layers";
import { captionColors, chatMark } from "@kit/theme/tokens.ts";
import { useDeviceInsets, useTheme } from "@kit/theme";
import { flashText, Icon, IconButton, Overlay, Press, shareIcon, Text, ZoomBox } from "@kit/ui";
import { shareNow } from "@kit/ui/share.web.ts";
import type { Drawn } from "./shot-paint.ts";
import type { ShotViewProps } from "./shot-view.tsx";

/** 一筆：顏色和走過的點（0～1，照圖片的寬高算，放大縮小都對得上）。 */
type Ink = { color: string; dots: [number, number][] };
const PENS = [chatMark.bad, captionColors.yellow, chatMark.shot, chatMark.send, captionColors.black, captionColors.white];
/** 筆的粗細：圖寬的百分之一左右。 */
const NIB = 0.011;
const isApple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function trace(g: CanvasRenderingContext2D, inks: readonly Ink[], w: number, h: number): void {
  Object.assign(g, { lineCap: "round", lineJoin: "round", lineWidth: w * NIB });
  for (const { color, dots } of inks) {
    const [first, ...rest] = dots;
    if (!first) continue;
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(first[0] * w, first[1] * h);
    // 只點一下也要有一個點。
    for (const [x, y] of rest.length ? rest : [first]) g.lineTo(x * w, y * h);
    g.stroke();
  }
}
/** 把畫的線和圖合成一張。 */
async function merged(page: Drawn, url: string, inks: readonly Ink[]): Promise<File> {
  if (!inks.length) return page.file;
  const img = Object.assign(new Image(), { src: url });
  await img.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: page.w, height: page.h });
  const g = canvas.getContext("2d")!;
  g.drawImage(img, 0, 0);
  trace(g, inks, page.w, page.h);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("合不起來");
  return new File([blob], page.file.name, { type: "image/png" });
}
async function share(files: File[]): Promise<void> {
  if (!navigator.canShare?.({ files })) return save(files, "這個瀏覽器不能直接分享，已經先下載");
  const ok = await shareNow({ files }, { title: "截圖準備好了", label: "分享" });
  if (ok === null) save(files, "這個瀏覽器不能直接分享，已經先下載");
}
/** 安卓、電腦直接存成檔案；iPhone 沒有直接存相簿的方法，要從分享選單按「儲存影像」。 */
async function keep(files: File[]): Promise<void> {
  if (isApple() && navigator.canShare?.({ files })) return void (await shareNow({ files }, { title: "截圖準備好了", message: "在選單裡按「儲存影像」", label: "儲存" }));
  save(files, "已下載");
}
function save(files: readonly File[], said: string): void {
  files.forEach((file, i) =>
    setTimeout(() => {
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    }, i * 250),
  );
  flashText(files.length > 1 ? `${said}（${files.length} 張）` : said);
}

export function ShotView({ pages, onClose }: ShotViewProps) {
  const { c } = useTheme();
  const safe = useDeviceInsets();
  const [i, setI] = useState(0);
  const [inks, setInks] = useState<Record<number, Ink[]>>({});
  const [pen, setPen] = useState<string | null>(null);
  const urls = useMemo(() => pages.map((p) => URL.createObjectURL(p.file)), [pages]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  useLayer(true, onClose);
  useLayer(!!pen, () => setPen(null));
  const page = pages[i]!;
  const mine = inks[i] ?? [];
  const put = (list: Ink[]) => setInks({ ...inks, [i]: list });
  const turn = (by: number) => setI(Math.min(pages.length - 1, Math.max(0, i + by)));
  // 分享選單只准在手指剛按下去時打開：平常先合好放著，按了馬上就有。
  const ready = useRef<Promise<File[]>>(Promise.resolve([]));
  useEffect(() => {
    ready.current = Promise.all(pages.map((p, n) => merged(p, urls[n]!, inks[n] ?? [])));
    ready.current.catch(() => undefined);
  }, [pages, urls, inks]);
  const out = (act: (f: File[]) => Promise<void>) => () => void ready.current.then(act).catch(() => flashText("現在存不了，請再試一次", "bad"));
  return (
    <Overlay label="截好的圖">
      <View style={{ flex: 1, backgroundColor: "black", paddingTop: safe.top, paddingBottom: safe.bottom }}>
        <View style={{ minHeight: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 4 }}>
          <IconButton fixed icon="chevron-back" label="返回" size={28} color={c.textOnAccent} onPress={() => (pen ? setPen(null) : onClose())} />
          <Text fixed style={{ flex: 1, color: c.textOnAccent, fontSize: 20, lineHeight: 28 }}>
            {pen ? "" : `${i + 1}/${pages.length}`}
          </Text>
          {pen ? (
            <>
              <Word label="復原" off={!mine.length} onPress={() => put(mine.slice(0, -1))} />
              <Word label="完成" onPress={() => setPen(null)} />
            </>
          ) : null}
        </View>
        <View style={{ flex: 1, minHeight: 0 }}>
          {pen ? (
            <Sheet page={page} url={urls[i]!} inks={mine} pen={pen} onInk={(x) => put([...mine, x])} />
          ) : (
            <ZoomBox key={i} onSwipe={turn} onDown={onClose}>
              <Sheet page={page} url={urls[i]!} inks={mine} />
            </ZoomBox>
          )}
        </View>
        {pen ? (
          <View style={{ minHeight: 76, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
            {PENS.map((x, n) => (
              <Press key={x} label={`${["紅", "黃", "綠", "藍", "黑", "白"][n]}色的筆`} aria-pressed={x === pen} onPress={() => setPen(x)} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: x === pen ? 34 : 26, height: x === pen ? 34 : 26, borderRadius: 17, borderWidth: 2, borderColor: c.textOnAccent, backgroundColor: x }} />
              </Press>
            ))}
          </View>
        ) : (
          <>
            {/* 筆放在圖的下面、不疊在圖上，長的圖才不會被它蓋住。 */}
            <View style={{ alignItems: "flex-end", paddingHorizontal: 12, paddingTop: 8 }}>
              <Press label="在圖上畫線" onPress={() => setPen(PENS[0]!)} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
                <Ring ink={c.textOnAccent} />
              </Press>
            </View>
            <View style={{ minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 }}>
              <IconButton fixed icon={shareIcon("thin")} label="分享" size={26} color={c.textOnAccent} onPress={out(share)} />
              <IconButton fixed icon="hg-save-down" label="下載" size={26} color={c.textOnAccent} onPress={out(keep)} />
            </View>
          </>
        )}
      </View>
    </Overlay>
  );
}
function Word({ label, off, onPress }: { label: string; off?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press label={label} disabled={off} onPress={onPress} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 14, opacity: off ? 0.4 : 1 }}>
      <Text fixed bold style={{ color: c.textOnAccent, fontSize: 17, lineHeight: 24 }}>
        {label}
      </Text>
    </Press>
  );
}
/** 彩色圈圈裡一支筆。 */
function Ring({ ink }: { ink: string }) {
  return (
    <div aria-hidden style={{ width: 40, height: 40, borderRadius: 40, padding: 2.5, boxSizing: "border-box", background: chatMark.ring }}>
      <div style={{ width: "100%", height: "100%", borderRadius: 40, background: "black", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Icon fixed name="hg-pen" size={20} color={ink} />
      </div>
    </div>
  );
}
/** 圖和上面畫的線；給了 pen 就可以畫。 */
function Sheet({ page, url, inks, pen, onInk }: { page: Drawn; url: string; inks: readonly Ink[]; pen?: string; onInk?: (x: Ink) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef<Ink | null>(null);
  // 畫面上的線不用和原圖一樣細，寬度最多一千點就夠清楚，也省記憶體。
  const k = Math.min(1, 1000 / page.w, 3000 / page.h);
  const [w, h] = [Math.round(page.w * k), Math.round(page.h * k)];
  const redraw = (more?: Ink) => {
    const g = canvas.current?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, w, h);
    trace(g, more ? [...inks, more] : inks, w, h);
  };
  useEffect(() => redraw());
  const dot = (e: PointerEvent): [number, number] => {
    // 圖是「整張放進來、置中」，兩邊或上下有黑邊，要扣掉才對得上。
    const r = canvas.current!.getBoundingClientRect();
    const n = Math.min(r.width / page.w, r.height / page.h);
    return [(e.clientX - r.left - (r.width - page.w * n) / 2) / (page.w * n), (e.clientY - r.top - (r.height - page.h * n) / 2) / (page.h * n)];
  };
  const end = () => {
    if (now.current) onInk?.(now.current);
    now.current = null;
  };
  const same = { position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: "contain" } as const;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <img src={url} alt="聊天截圖" draggable={false} style={same} />
      <canvas
        ref={canvas}
        width={w}
        height={h}
        onPointerDown={(e) => {
          if (!pen) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          redraw((now.current = { color: pen, dots: [dot(e)] }));
        }}
        onPointerMove={(e) => {
          if (!now.current) return;
          now.current.dots.push(dot(e));
          redraw(now.current);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        style={{ ...same, touchAction: "none", pointerEvents: pen ? "auto" : "none", cursor: pen ? "crosshair" : undefined }}
      />
    </div>
  );
}
