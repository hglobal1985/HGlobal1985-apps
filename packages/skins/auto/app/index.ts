/** 自動套色：App 裡面。版面、動畫、聲音都是經典校園的，顏色、主選單、頁首和聊天室的底換成那一款的。 */
import { CARDS } from "../../cards.ts";
import { COLORS, type OtherSkin, type SkinColors } from "../../colors.ts";
import { ownMusic } from "../../../shared/src/music.ts";
import { classic } from "../../../kit/src/skin/classic/index.ts";
import type { Skin } from "../../../kit/src/skin/types.ts";
import { SITE_LOOK } from "../../../kit/src/theme/theme.tsx";
import { AutoNav } from "./nav.tsx";
import { autoTrims } from "./trims.tsx";

export const makeSkin = (id: string, name: string, kind: Skin["kind"], x: SkinColors): Skin => ({
  ...classic,
  id,
  name,
  kind,
  slogan: "",
  look: { ...SITE_LOOK, key: id, light: x.light, dark: x.dark, alarm: x.alarm, trim: autoTrims(x) },
  parts: { ...classic.parts, nav: AutoNav },
  music: ownMusic(id).map((m) => ({ id: m.id, title: m.title, song: m.song })),
  inapp: id,
});
/** 染色測試帶進來的怪顏色（apps/app/tests/live/dye.mjs）；平常是空的。 */
const dyed = (): SkinColors | undefined => (globalThis as { hgDye?: SkinColors }).hgDye;
export default function autoSkin(id: string): Skin {
  const card = CARDS.find((c) => c.id === id)!;
  return makeSkin(id, card.name, card.kind, dyed() ?? COLORS[id as OtherSkin]);
}
