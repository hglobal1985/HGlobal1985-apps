import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export type ImgProps = {
  src: string | null | undefined;
  /** 在畫面上大約多寬（點）。伺服器會給剛好夠大的那一張。 */
  w?: number;
  /** 外框的寬 ÷ 高，例如 16 / 9；給 fill 就跟著外面的框。 */
  ratio?: number;
  fill?: boolean;
  /** cover 填滿裁邊（預設）；contain 整張看得到（標誌、海報）。 */
  fit?: "cover" | "contain";
  /** 圖的說明；旁邊已經有字就不用給。 */
  alt?: string;
  /** 一打開就看得到的大圖（封面）給 true，其他的捲到附近才下載。 */
  eager?: boolean;
  /** 很小的預覽圖（data:），大圖還沒來時先墊著。 */
  tiny?: string | null;
  radius?: number;
  /** 沒有圖、圖壞掉時的樣子：app＝App 圖示（預設）、none＝只有底色，或自己畫。 */
  fallback?: "app" | "none" | ReactNode;
  /** 透明背景的圖不要底色。 */
  clear?: boolean;
  /** 裁切時對準哪裡，例如 "50% 20%"。 */
  focus?: string;
  /** 只顯示這一塊（16:9；x、y＝左上角、w＝寬度佔整張的幾成，都是 0～1）。封面用 `<Img {...fromPic(pic)} />` 最方便。 */
  rect?: { x: number; y: number; w: number } | null;
  avatar?: boolean;
  /** 圖載好以後告訴你真正的寬 ÷ 高（事先不知道比例的圖才用）。 */
  onRatio?: (ratio: number) => void;
  /** 疊在圖上面的東西（播放鈕、時間）。 */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** 伺服器給的圖（shared 的 Pic）→ Img 要的參數：`<Img {...fromPic(course.pic)} ratio={16 / 9} />`。 */
export const fromPic = (p: { src: string; rect?: ImgProps["rect"]; y?: number; tiny?: string | null } | null | undefined): Pick<ImgProps, "src" | "rect" | "focus" | "tiny"> => ({ src: p?.src ?? null, rect: p?.rect, focus: p?.y === undefined ? undefined : `50% ${Math.round(p.y * 100)}%`, tiny: p?.tiny });
