/**
 * 「下載」的資格（杜杜龍 2026-12-29）：每個人都看得到「下載」，沒有資格的按了說明原因，並且告訴他可以直接打開來看。
 * 能不能下載只由 @shared/gate-download.ts 決定，伺服器算好放在檔案的 save（可以下載的沒有這一欄）。
 */
import { View } from "react-native";
import { go } from "@kit/layers";
import { herePath } from "@kit/session/old";
import { useTheme } from "@kit/theme";
import { choiceSheet, flashText, Icon, IconButton } from "@kit/ui";
import { sessionStore } from "@kit/session";
import type { DownloadGate } from "@shared/gate-download.ts";

/** 按了「下載」：可以下載回 true；不行就說明，onLook＝「打開來看」（已經打開的不用給）。 */
export async function maySave(gate: DownloadGate | undefined, onLook?: () => void): Promise<boolean> {
  if (!gate || gate.open) return true;
  if (gate.why === "busy" || (gate.why === "login" && sessionStore.get().state === "unknown")) return flashText("正在認你是誰，等一下再按一次"), false;
  const pick = await choiceSheet({
    title: gate.title, message: gate.note, cancel: "知道了",
    options: [
      ...(onLook ? [{ key: "look", label: "打開來看", icon: "eye-outline" as const, tone: "primary" as const }] : []),
      ...(gate.why === "login" ? [{ key: "login", label: "登入", icon: "person-circle-outline" as const, tone: onLook ? ("plain" as const) : ("primary" as const) }] : []),
      ...(gate.why === "rank" ? [{ key: "rank", label: "更新我的獎銜", icon: "ribbon-outline" as const }] : []),
    ],
  });
  if (pick === "look") onLook?.();
  if (pick === "login") go(`/gate?back=${encodeURIComponent(herePath())}`);
  if (pick === "rank") go("/me/settings/profile?open=rank");
  return false;
}
/** 按了附件要打開來看：可以回 true；不行就說明原因和怎麼辦（杜杜龍 2026-12-31：預覽和下載是兩種資格）。 */
export const mayLook = (gate: DownloadGate | undefined): Promise<boolean> => maySave(gate);
/** 檔案那一列右邊的「下載」。沒有資格的是灰色加一個小鎖頭，但是按得到。 */
export function SaveKey({ name, gate, onPress }: { name: string; gate: DownloadGate | undefined; onPress: () => void }) {
  const { c, sz } = useTheme();
  const shut = !!gate && !gate.open;
  return (
    <View>
      <IconButton icon="download-outline" label={`下載「${name}」${shut ? `（${gate.title}）` : ""}`} color={shut ? c.textMuted : c.accentText} onPress={onPress} />
      {shut ? (
        <View style={{ position: "absolute", right: sz(7), bottom: sz(7), width: sz(17), height: sz(17), borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, pointerEvents: "none" }}>
          <Icon name="lock-closed" size={12} color={c.textMuted} />
        </View>
      ) : null}
    </View>
  );
}
