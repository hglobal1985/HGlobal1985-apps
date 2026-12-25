/** 展示頁用的假資料（都是編的，圖是當場畫的）。 */
import type { PersonLike } from "@kit/ui";

const svg = (body: string, w = 800, h = 450) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;
export const COVER = svg('<rect width="800" height="450" fill="#dfeee2"/><circle cx="600" cy="130" r="70" fill="#f5c842"/><path d="M0 330 Q200 230 400 320 T800 290 V450 H0Z" fill="#2f8a5b"/><path d="M0 390 Q240 320 480 380 T800 360 V450 H0Z" fill="#0c603c"/>');
export const TALL = svg('<rect width="600" height="850" fill="#fdf2d0"/><rect x="60" y="80" width="480" height="300" rx="24" fill="#2f8a5b"/><rect x="60" y="430" width="480" height="40" rx="10" fill="#0c603c"/><rect x="60" y="500" width="360" height="26" rx="8" fill="#c9b98a"/><rect x="60" y="550" width="400" height="26" rx="8" fill="#c9b98a"/>', 600, 850);
export const PEOPLE: PersonLike[] = [
  { id: "p1", code: "TW1000001", name: "林示範", avatar: null, rankName: "紅寶石", center: { id: "c1", name: "中正中心" }, registered: true },
  { id: "p2", code: "TW1000002", name: "名字很長很長的王範例小姐", avatar: COVER, rankName: "創辦人鑽石", center: { id: "c2", name: "高雄鳳山第二教育中心" }, registered: true },
  { id: "p3", name: "陳試用", avatar: null, rankName: null, center: null, registered: false },
];
