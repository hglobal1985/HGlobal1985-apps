/** 勾選訊息以後，最下面那一列：取消｜站內（N）｜其他App（N）。 */
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayer } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { shadow } from "@kit/theme/tokens.ts";
import { Button, flashText, fullUrl } from "@kit/ui";
import { CHAT_SHARE_MAX, type ChatMsg } from "@shared/chat.ts";
import { shareOut } from "./share-out";

/** 畫面上看到的原文；照片、影片、檔案給網址。 */
const textOf = (m: ChatMsg): string => (m.file ? (m.file.link ?? (m.file.url ? fullUrl(m.file.url) : m.file.name)) : m.person ? `${m.person.name}\n${fullUrl(`/people/${m.person.id}`)}` : m.body);
export default function ShareBar({ msgs, onClose, onInside }: { msgs: ChatMsg[]; onClose: () => void; onInside: () => void }) {
  const { c, sp } = useTheme();
  const safe = useSafeAreaInsets();
  useLayer(true, onClose);
  const n = msgs.length;
  const over = n > CHAT_SHARE_MAX.items;
  const go = (act: () => void) => () => (!n ? flashText("請先勾選要分享的訊息") : over ? flashText(`一次最多分享 ${CHAT_SHARE_MAX.items} 則`, "bad") : act());
  return (
    <View style={{ flexDirection: "row", gap: sp(8), backgroundColor: c.bar, paddingHorizontal: sp(12), paddingTop: sp(10), paddingBottom: sp(10) + safe.bottom, boxShadow: shadow.nav }}>
      <View style={{ flex: 1 }}>
        <Button fullWidth size="small" variant="cancel" label="取消" onPress={onClose} />
      </View>
      <View style={{ flex: 1.2 }}>
        <Button fullWidth size="small" label={`站內（${n}）`} onPress={go(onInside)} />
      </View>
      <View style={{ flex: 1.4 }}>
        <Button fullWidth size="small" variant="secondary" label={`其他App（${n}）`} onPress={go(() => void shareOut(msgs.map(textOf).join("\n\n")).then((ok) => ok && onClose()))} />
      </View>
    </View>
  );
}
