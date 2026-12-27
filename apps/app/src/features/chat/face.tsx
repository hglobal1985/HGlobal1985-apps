/** 聊天裡的頭像：右下角獎章、左下角「有沒有開手機通知」的小鈴鐺、左上角釘選記號。 */
import { View } from "react-native";
import { HQ_ID, isChatRole, type ChatHelper, type ChatPeer } from "@shared/chat.ts";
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
      {peer.id === HQ_ID ? <HqMark px={px} /> : isChatRole(peer.id) && !peer.avatar ? <Round icon="business" px={px} /> : <Avatar name={peer.name} src={peer.avatar} badge={peer.badge} size={size} href={href} fixed={fixed} />}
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
/** 圓底小圖示：沒有頭像的中心。 */
function Round({ icon, px }: { icon: "business"; px: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: px, height: px, borderRadius: px, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
      <Icon fixed name={icon} size={px * 0.5} color={c.accentText} />
    </View>
  );
}
/**
 * 寰宇總部：官方標誌（圖從 apps/homework-app/assets/hg-logo.png 縮小；推播通知用的是同一張的白底版 hq-push.png）。
 * 白色圓底是標誌本身的底色，每一款佈景都一樣。speaker＝「寰宇總部廣播系統」，右下角多一個小喇叭。
 */
export function HqMark({ px, speaker }: { px: number; speaker?: boolean }) {
  const { c } = useTheme();
  const dot = Math.round(px * 0.4);
  return (
    <View style={{ width: px, height: px }}>
      <View style={{ width: px, height: px, borderRadius: px, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: chatMark.logo, padding: px * 0.07 }}>
        <View style={{ flex: 1 }}>
          <Img src="/chat/hq.webp" w={px} fill fit="contain" clear eager alt="" fallback="none" />
        </View>
      </View>
      {speaker ? (
        <View style={{ position: "absolute", right: -3, bottom: -3, width: dot, height: dot, borderRadius: dot, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: c.surface, backgroundColor: c.accent }}>
          <Icon fixed name="megaphone" size={dot * 0.58} color={c.textOnAccent} />
        </View>
      ) : null}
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
