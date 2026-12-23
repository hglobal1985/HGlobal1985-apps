/**
 * 「首頁短影音第一支已經動了」的訊號（杜杜龍 2026-12-22 嫌第一次進短影音的瓢蟲要等約 3 秒；2026-12-23 從「清單出來」改成「第一支真的動了」）。
 * 其他分頁的預先載入（app/_layout.tsx 的 warmTabChunks）會等這個訊號再開始，
 * 不要跟短影音搶網路、伺服器和手機運算；最多等 8 秒，沒等到也照常預載。
 */
let done: () => void = () => undefined;
const ready = new Promise<void>((r) => (done = r));

/** 短影音第一支動了（或等太久、使用者已經往下滑）時呼叫一次（重複呼叫沒關係）。 */
export function markFirstFeed(): void {
  done();
}

/** 等短影音第一支動了（最多 ms 毫秒）。 */
export function afterFirstFeed(ms = 8000): Promise<void> {
  return Promise.race([ready, new Promise<void>((r) => setTimeout(r, ms))]);
}

/**
 * 拿掉開站時蓋在最上面的「黑底瓢蟲」等待畫面（只有直接打開首頁才有，apps/launch/scripts/embed-static.mjs 的 #hg-wait；杜杜龍 2026-12-23）。
 * 短影音頁畫好自己的瓢蟲後呼叫；其他任何畫面（換頁、維護中、錯誤畫面）也要呼叫，不可以讓它一直蓋著。
 */
export function dropBootWait(): void {
  if (typeof document === "undefined") return;
  document.getElementById("hg-wait")?.remove();
  document.documentElement.classList.remove("hg-reel");
}
