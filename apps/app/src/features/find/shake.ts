/** 搖一搖（手機 App 版：先不放）。網頁版是 shake.web.ts。 */
/** no＝這台沒有；ask＝要他先按一下允許（iPhone）；on＝可以直接用。 */
export type ShakeState = "no" | "ask" | "on";
export const shakeState = (): ShakeState => "no";
export const allowShake = async (): Promise<boolean> => false;
export const onShake = (_run: () => void): (() => void) => () => undefined;
