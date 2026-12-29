/** 把聊天室裡的一段畫成圖片（手機 App 版還沒有）。網頁版是 shot-paint.web.ts。 */
export type Drawn = { file: File; w: number; h: number };
export async function drawShot(_from: string, _to: string): Promise<Drawn[]> {
  return [];
}
