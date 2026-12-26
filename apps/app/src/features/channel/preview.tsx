/** 手機 App 版只放封面，不自動播放。 */
import type { ChannelCard } from "@shared/locker.ts";

export const Preview = (_: { card: ChannelCard; sound: boolean }) => null;
