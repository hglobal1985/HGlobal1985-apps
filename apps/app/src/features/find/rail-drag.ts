/** 手指按住左邊上下滑（手機 App 版）：先不做，點一下照樣可以換區。網頁版是 rail-drag.web.ts。 */
export type RailDrag = {
  /** 一格多高、幾格。 */
  row: number;
  count: number;
  /** 每一區都放得下：手指一滑就算；放不下時要先按住一下，不然是在捲左邊。 */
  fits: boolean;
  /** 滑到第幾區（可以在兩區中間）；放開是 null，last＝放開時停在哪一區。 */
  onMove: (at: number) => void;
  onEnd: (last: number) => void;
};
export function useRailDrag(_box: { current: unknown }, _on: RailDrag | null): void {
  // 手機 App 版不用做事
}
