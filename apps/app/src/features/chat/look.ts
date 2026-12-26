/** 聊天室的顏色：平常是大家看慣的藍底綠泡泡；過節時跟著佈景換（杜杜龍 2026-12-27）。 */
import { useTheme } from "@kit/theme";
import { chatDark, chatLight, type ChatPaint } from "@kit/theme/tokens.ts";

export type ChatColors = ChatPaint;
export const useChatColors = (): ChatColors => {
  const { dark, look } = useTheme();
  const mine = look.trim?.chat;
  return dark ? (mine?.dark ?? chatDark) : (mine?.light ?? chatLight);
};
