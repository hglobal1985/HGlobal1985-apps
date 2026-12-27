/** 按住偷看時手指滑到哪（手機 App 版：不跟手指，開著讓人點）。網頁版是 finger.web.ts。 */
export type Finger = { /** 手指動了。 */ move: (x: number, y: number) => void; /** 放開；moved＝有滑動過。 */ up: (x: number, y: number, moved: boolean) => void; /** 被系統打斷。 */ cancel: () => void };
export const followFinger = (_on: Finger): (() => void) => () => undefined;
