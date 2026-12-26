/** 標誌放在底色上的樣子，和找課頁的品牌卡一樣。look 不寫＝跟著現在的畫面是淺色還是深色。 */
import { Cover } from "@kit/content";
import type { BrandDoc } from "@shared/studio-api.ts";
import { picOf } from "../../studio/pics.ts";

export function LogoBox({ doc, w, look }: { doc: BrandDoc; w: number; look?: "light" | "dark" }) {
  if (doc.bg && !look) return <Cover pic={{ src: picOf(doc.bg) }} title={doc.name} w={w} />;
  // 規矩例外：標誌沒設底色就是白的（和前台一樣），不是畫面的配色。
  const light = doc.bgColor || "#FFFFFF";
  const dark = doc.bgColorDark || light;
  const color = look === "dark" ? dark : light;
  return <Cover pic={doc.logo ? { src: picOf(doc.logo), logo: { color, dark: look ? color : dark } } : null} title={doc.name || "品牌"} tint="sage" w={w} />;
}
