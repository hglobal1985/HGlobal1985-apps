/** 自動套色：LINE 引導頁。用綠櫻桃園的植物，天空、山坡、大門、按鈕換成那一款的顏色。 */
import { GARDENS } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { mix } from "../../../apps/app/stage/guide/plants.ts";
import type { SkinColors } from "../colors.ts";

export function autoGuide(id: string, name: string, x: SkinColors): GuideSkin {
  const { plain, sky, spark } = x;
  const pale = (k: number): string => mix(plain.main, "#ffffff", k);
  return {
    garden: { ...GARDENS[0]!, key: id, name, sky: [plain.line, plain.back], night: [sky[0], sky[1]], hills: [pale(0.78), pale(0.68), pale(0.58)], dusk: [mix(sky[1], "#ffffff", 0.06), mix(sky[1], "#ffffff", 0.12), mix(sky[1], "#ffffff", 0.18)], door: plain.main, frame: plain.ink, petals: [spark, pale(0.4), pale(0.7)] },
    css: `.og-go,.og-dk .og-go{background:${plain.main};color:#fff;box-shadow:0 6px 16px ${plain.main}59}.og-go:before{border-color:${plain.main}}.og-dk .og-go:before{border-color:${spark}}.og-hd path+path{stroke:${plain.main}}.og-help button{background:${plain.main}}`,
  };
}
