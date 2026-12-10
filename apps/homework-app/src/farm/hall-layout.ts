/**
 * 交誼廳的版面計算（2026-12-04 架構健康檢查：從 ada-hall.tsx 抽出，純函式、不依賴 React Native，可以自動測試）。
 *
 * 「統一縮放」（杜杜龍 2026-12-04，橫式與直式都一樣）：所有元件（資訊卡、信箱、旗子、國名、按鈕）都照基準畫面的**設計座標**排
 * （橫式 844×390、直式 390×620 起，平板比較寬就多出橫向空間），視窗放大只算一個倍率 u，整個內容包在一個 scale(u) 的容器裡一起放大；
 * dw×dh＝視窗尺寸 ÷ u 是設計座標的畫面大小。新增元件一律用設計座標排，不要在個別元件另寫放大程式。
 * 背景場景（牆、展板、光束）仍用像素，傳進去的位置要乘 u。
 */
import { wideGeom } from "./ada-panels.ts";
import { clamp } from "./util.ts";

/** 彩旗串：被選中的旗子是其他旗子的幾倍大（杜杜龍 2026-12-03：要更大）。 */
export const BIG = 2.4;
/** 被選中那面旗的寬度。 */
export const selectedWidth = (sz: number) => Math.round(sz * BIG);
/** 被選中那面旗（在旗繩最低處）的下緣離彩旗串頂端有多遠：舞台要讓出這麼多空間。 */
export const buntingBottom = (sz: number) => Math.round(5 + sz * 0.8 + sz * BIG * 0.7);
/** 彩旗串需要的總高度（旗繩下垂＋最大那面旗＋留白），讓外面決定放在哪裡、舞台留多少空間。 */
export const buntingHeight = (sz: number) => Math.round(sz * 0.8 + sz * BIG * 0.7 + 16);

/** 功能鈕：寬 64 的方框＋下方標籤；SwitchHub（我要交作業）大圓鈕半徑 44。 */
export const BUTTON_W = 64;

/** 依視窗大小決定橫式或直式、統一縮放倍率 u，以及設計座標的畫面大小。 */
export function hallScale(w: number, h: number) {
  // 橫式（電腦、iPad 橫式、手機橫式；杜杜龍 2026-12-03）：寬高比 1.2 以上才啟用——舞台依寬度攤開、國旗改彩旗串、功能鈕改左側弧形
  const wide = w >= 560 && w / h >= 1.2;
  const u = wide ? clamp(Math.min(w / 844, h / 390), 0.8, 2.2) : clamp(Math.min(w / 390, h / 620), 0.9, 2.2);
  return { wide, u, dw: w / u, dh: h / u };
}

/** 平板直式：前三塊展板頂端（由左到右），形成高低階梯並避開左上資訊卡（杜杜龍 2026-12-04）。 */
export const STEP_TOPS = [112, 96, 80];
/** 四大基石展板位置（杜杜龍 2026-12-02：先上提過，之後又要求往下移一些）。 */
export const DOWN = 10;

/** 直式版面（設計座標）。insetBottom＝手機底部安全區（像素）。 */
export function portraitLayout(dw: number, dh: number, u: number, insetBottom = 0) {
  // 直式平板（設計寬度比手機寬很多；杜杜龍 2026-12-04）：按鈕弧縮小、更靠近中央大圓鈕，國旗走廊收窄在中間，展板底座往下移讓展板更高
  const tab = dw > 420;
  const EX = tab ? 44 : 0; // 展板底座往下移的設計像素（展板頂端不動、變高）
  const HB = tab ? 70 : 92; // 大圓鈕中心離視窗底部的距離（平板再往下移）
  const BK = tab ? 0.82 : 1; // 平板：整組功能鈕（含大圓鈕）縮小，更靠近中央
  const R = tab ? 130 : Math.min(dw / 2 - 40, 150); // 彩虹弧半徑（圓弧，按鈕之間不會互相蓋住）
  const flagW = tab ? 380 : dw; // 國旗走廊寬度（平板收窄、置中）
  const bottom = dh - insetBottom / u;
  // 國旗景深走廊：從「四大基石展板」底座（深色橫條）下緣開始（最遠的旗子貼在這裡），到下方功能按鈕上緣為止
  const flagTop = Math.round(dh * 0.27 + 18 + DOWN / u) + EX;
  // 弧形按鈕最上緣以上才是國旗走廊（國名標籤在走廊裡，不能被按鈕蓋住；杜杜龍 2026-12-02 回報 Mac 瀏覽器國名被遮）
  const flagH = tab ? Math.max(150, Math.round(bottom - HB - BK * (R + 2) - 22 - flagTop)) : Math.max(150, Math.round(bottom - (106 + R) - flagTop));
  // B 款：六顆功能鈕排成彩虹弧，中央一顆大金色圓鈕＝我要交作業（選課程）
  const hubC = { x: dw / 2, y: bottom - HB };
  const arcY = hubC.y + 28; // 弧的圓心比大圓鈕低一點：兩側最下面的按鈕與作業名牌同高（切齊）
  return { tab, EX, BK, R, flagW, flagTop, flagH, hubC, arcY, minTop: tab ? STEP_TOPS : undefined, labelW: tab ? 430 : undefined };
}

/** 直式第 i 顆（共 n 顆）功能鈕的中心（未套用 BK 縮放前；縮放以 hubC 為中心）。 */
export function portraitButton(L: ReturnType<typeof portraitLayout>, i: number, n: number) {
  const a = Math.PI - (Math.PI / (n - 1)) * i;
  return { x: L.hubC.x + L.R * Math.cos(a), y: L.arcY - L.R * Math.sin(a) };
}

/** 橫式版面（設計座標）。w×h＝視窗像素，insetTop／insetBottom＝安全區（像素）。 */
export function wideLayout(w: number, h: number, u: number, insetTop = 0, insetBottom = 0, n = 6) {
  const dw = w / u;
  const dh = h / u;
  const sz = 34; // 彩旗串每面旗的寬度
  const barTopY = 2 + insetTop / u; // 彩旗串貼近視窗上緣；左上資訊卡與信箱在旗串前面，把左邊的旗子蓋住
  // 左側：「我要交作業」大圓鈕靠左、上下置中，六顆功能鈕沿右側半橢圓弧環繞（直式彩虹弧轉 90 度）
  const areaTop = barTopY + 64; // 左上資訊卡與信箱的下緣
  const areaBot = dh - 8 - insetBottom / u;
  // 弧線高度倍數：中間相鄰兩顆的上下間距維持 1.05 顆按鈕高（6 顆＝1.7；按鈕變多就把弧拉高，2026-12-10 加「花園」成 7 顆時改成依顆數計算）
  const gap = n % 2 ? Math.sin(Math.PI / (n - 1)) : 2 * Math.sin(Math.PI / (2 * (n - 1)));
  const kArc = n === 6 ? 1.7 : 1.05 / gap;
  const kc = clamp((areaBot - areaTop) / (2 * kArc + 0.84) / 72, 0.62, 0.85); // 按鈕縮放：只用來讓全部按鈕放得下（矮的視窗縮小）
  const hubR = 44 * kc;
  const hubX = Math.max(52, 8 + hubR + 6);
  const hubY = (areaTop + areaBot) / 2;
  // 7 顆以上：弧拉得比較高，最下面那顆的標籤（按鈕下緣 46×kc）也要留在畫面內，所以多扣一點
  const arcRy = Math.min(kArc * 72 * kc, (areaBot - areaTop - (n === 6 ? 72 : 82) * kc) / 2);
  const arcRx = Math.min(140, arcRy * 1.3);
  const leftW = Math.round(hubX + arcRx + 32 * kc + 12); // 左側功能區的寬度：四大基石放在它的右邊
  // 國名＋安麗官網放在最左邊 FREEDOM 展板的正上方，被選中的國旗在國名正上方
  const labelH = 64; // 國名在上、安麗官網在下（兩行）
  const labelTop = barTopY + buntingBottom(sz) + 2;
  const labelW = clamp(dw * 0.4, 220, 440);
  const reserveR = barTopY + Math.round(sz * 1.5) + 8;
  const reserveL = labelTop + labelH;
  const wg = wideGeom(w, h, leftW * u, reserveR * u, reserveL * u);
  const p0 = wg.panels[0]!;
  const labelCx = clamp(((p0.x + p0.w / 2) * wg.s) / u, Math.max(238 + selectedWidth(sz) / 2 + 6, leftW + 60), dw - labelW / 2 - 8);
  return { sz, barTopY, areaTop, areaBot, kc, hubR, hubX, hubY, arcRx, arcRy, leftW, labelH, labelTop, labelW, labelCx, reserveR, reserveL, wg };
}

/** 橫式第 i 顆（共 n 顆）功能鈕的中心。 */
export function wideButton(L: ReturnType<typeof wideLayout>, i: number, n: number) {
  const a = -Math.PI / 2 + (Math.PI / (n - 1)) * i;
  return { x: L.hubX + L.arcRx * Math.cos(a), y: L.hubY + L.arcRy * Math.sin(a) };
}
