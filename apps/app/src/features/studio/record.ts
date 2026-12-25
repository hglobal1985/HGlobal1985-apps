/** 手機 App 的錄音之後再接；現在是網頁版。 */
import type { StartRecord } from "./record-types.ts";

export const canRecord = (): boolean => false;
export const startRecord: StartRecord = () => Promise.reject(new Error("這個版本還不能錄音"));
