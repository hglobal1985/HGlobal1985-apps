import { useTheme } from "@kit/theme";
import { chatDark, chatLight } from "@kit/theme/tokens.ts";

export type ChatColors = Record<keyof typeof chatLight, string>;
export const useChatColors = (): ChatColors => (useTheme().dark ? chatDark : chatLight);
