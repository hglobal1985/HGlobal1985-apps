export type ClipVideoProps = {
  src: string;
  /** 只播這一段，播完從頭再播。 */
  from: number;
  to: number;
  /** 打開就播。 */
  auto?: boolean;
  label: string;
  ratio?: number;
  /** 最高幾點（直式影片不要佔滿整個畫面）。 */
  tall?: number;
};
