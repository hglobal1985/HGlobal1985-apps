/** 聊天裡的頭像：右下角獎章、左下角「有沒有開手機通知」的小鈴鐺、左上角釘選記號。 */
import { View } from "react-native";
import { HQ_ID, type ChatHelper, type ChatPeer } from "@shared/chat.ts";
import { useTheme } from "@kit/theme";
import { chatMark } from "@kit/theme/tokens.ts";
import { Avatar, Icon, Img } from "@kit/ui";

export function Face({ peer, size = 52, bell, pinned, href, fixed }: { peer: Pick<ChatPeer, "id" | "name" | "avatar" | "badge">; size?: number; bell?: boolean; pinned?: boolean; href?: string; fixed?: boolean }) {
  const { c, sz } = useTheme();
  const px = fixed ? size : sz(size);
  const dot = Math.round(px * 0.36);
  const corner = { position: "absolute", width: dot, height: dot, borderRadius: dot, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: c.surface } as const;
  return (
    <View style={{ width: px, height: px }}>
      {peer.id === HQ_ID ? <Round icon="business" px={px} /> : <Avatar name={peer.name} src={peer.avatar} badge={peer.badge} size={size} href={href} fixed={fixed} />}
      {bell === undefined ? null : (
        <View aria-label={bell ? "對方有開手機通知" : "對方還沒開手機通知"} style={[corner, { left: -3, bottom: -3, backgroundColor: bell ? c.success : c.track }]}>
          <Icon fixed name={bell ? "notifications" : "notifications-off"} size={dot * 0.62} color={bell ? c.textOnAccent : c.textMuted} />
        </View>
      )}
      {pinned ? (
        <View aria-label="已釘選" style={[corner, { left: -4, top: -4, backgroundColor: chatMark.pin }]}>
          <View style={{ transform: [{ rotate: "45deg" }] }}>
            <Icon fixed name="pin" size={dot * 0.66} color={c.textOnAccent} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
/** 不是某個人的（寰宇總部、AI助理）：淡綠圓底加圖示。 */
export function Round({ icon, px }: { icon: "business" | "megaphone" | "chatbubbles" | "clipboard" | "logo-buffer"; px: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: px, height: px, borderRadius: px, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
      <Icon fixed name={icon} size={px * 0.5} color={c.accentText} />
    </View>
  );
}
/** 三位 AI助理的頭像（杜杜龍 2026-12-18 挑的長相，圖在 apps/app/public/chat/）。 */
export function Helper({ kind, size = 52 }: { kind: ChatHelper["key"]; size?: number }) {
  const { sz } = useTheme();
  const px = sz(size);
  return (
    <View style={{ width: px, height: px, borderRadius: px, overflow: "hidden" }}>
      <Img src={`/chat/${kind}.svg`} w={px} fill eager alt="" fallback="none" />
    </View>
  );
}
