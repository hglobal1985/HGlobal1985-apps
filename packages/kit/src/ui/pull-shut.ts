/** 清單已經在最上面還往下拉：拉的是整個面板。手機 App 版先只能拉上面的灰色膠囊。 */
import type { RefObject } from "react";

export type PullShut = { drag: (dy: number) => void; /** 放手：拉了多遠、最後多快（每毫秒幾點）。 */ end: (dy: number, speed: number) => void };
export function usePullShut(_box: RefObject<unknown>, _on: boolean, _how: PullShut): void {}
