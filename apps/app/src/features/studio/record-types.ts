import type { Picked } from "@kit/ui";
/** 錄音中：level 是現在多大聲（0～1）；stop 回錄好的檔案；cancel 不要了。 */
export type Recording = { level: () => number; stop: () => Promise<Picked>; cancel: () => void };
export type StartRecord = () => Promise<Recording>;
