import type { ReactNode } from "react";

export type ListProps<T> = {
  items: readonly T[];
  render: (item: T, index: number) => ReactNode;
  keyOf: (item: T, index: number) => string | number;
  /** 一筆大約多高；估得越準，捲軸越不會跳。 */
  rowHeight?: number;
  gap?: number;
  /** 一列幾個（卡片牆）；請用 useLayout() 算，不要寫死。 */
  columns?: number;
  header?: ReactNode;
  footer?: ReactNode;
  /** 一筆都沒有時顯示什麼。 */
  empty?: ReactNode;
  /** 快到底時要做的事（useMore 給的 more）；沒有下一頁就給 null。 */
  more?: (() => void) | null;
  group?: number;
};
