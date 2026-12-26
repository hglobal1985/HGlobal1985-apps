import type { SettingDef } from "./def.ts";
import { adminSettings } from "./admin.ts";
import { idSettings } from "./id.ts";
import { leadSettings } from "./lead.ts";
import { studioSettings } from "./studio.ts";
import { talkSettings } from "./talk.ts";
import { walkSettings } from "./walk.ts";
import { watchSettings } from "./watch.ts";

/** 全部的後台設定。要新增：放進自己那一區的檔案，不要改這裡。 */
export const SETTINGS = { ...leadSettings, ...idSettings, ...watchSettings, ...adminSettings, ...studioSettings, ...talkSettings, ...walkSettings };
export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = (typeof SETTINGS)[K] extends SettingDef<infer T> ? T : never;
export { setting, shape, type SettingDef } from "./def.ts";
