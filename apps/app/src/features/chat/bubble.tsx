/** 一則訊息：泡泡、旁邊的小字（誰傳的、已讀、幾點）、引用、照片檔案、還在傳或傳不出去的樣子。 */
import { memo, useRef } from "react";
import { Platform, Pressable, View, type HostInstance } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { chatMark } from "@kit/theme/tokens.ts";
import { Icon, Press, shareIcon, Spinner, Text, type Anchor } from "@kit/ui";
import type { ChatMsg, ChatPeer } from "@shared/chat.ts";
import { clockText, pieces, recalledText, urlsOf, type Out } from "./core.ts";
import { Face } from "./face.tsx";
import type { ChatColors } from "./look.ts";
import { FileCard, LinkCard, Media, PersonCard } from "./media.tsx";
import { openUrl } from "./open-url.ts";

/** 泡泡會叫的動作：每次都是同一份，泡泡才不會跟著重畫。 */
export type Acts = {
  menu: (m: ChatMsg, at: Anchor, out?: Out) => void;
  jump: (seq: number) => void;
  view: (m: ChatMsg) => void;
  pick: (seq: number) => void;
  fail: (o: Out) => void;
  /** 泡泡旁邊的分享圓鈕：進入勾選，這一則先勾好。 */
  share: (m: ChatMsg) => void;
};
export type BubbleProps = {
  m: ChatMsg;
  k: string;
  first: boolean;
  out?: Out;
  /** 對方看過了。 */
  read: boolean;
  peer: ChatPeer;
  colors: ChatColors;
  acts: Acts;
  /** 正在搜尋的字；now＝目前停在這一則的第幾個。 */
  q: string;
  now: number;
  /** 勾選模式：off＝沒有在勾、yes、no；bare＝正在選截圖範圍，旁邊的分享圓鈕先收起來。 */
  pick: "off" | "yes" | "no" | "bare";
  /** 剛跳過來的那一則閃一下。 */
  flash: boolean;
};
/** 手機上長按不可以跳出「拷貝、查詢」和反白。 */
const noSelect = (desk: boolean): object => (desk ? {} : { userSelect: "none", WebkitTouchCallout: "none" });

export const Bubble = memo(function Bubble({ m, k, first, out, read, peer, colors, acts, q, now, pick, flash }: BubbleProps) {
  const { c, sz } = useTheme();
  const { desk } = useLayout();
  const box = useRef<HostInstance>(null);
  const { mine } = m;
  const menu = () => box.current?.measureInWindow((x, y, w, h) => acts.menu(m, { x, y, w, h }, out));
  const press = { onLongPress: menu, delayLongPress: 380 };
  const [ink, back] = mine ? [colors.mineText, colors.mine] : [colors.theirsText, colors.theirs];
  const soft = mine ? "rgba(0,0,0,0.55)" : colors.hint;
  const bare = !m.recalled && (m.kind === "image" || m.kind === "video") && !!m.file && !m.file.gone;
  const link = m.kind === "text" && !m.recalled ? urlsOf(m.body)[0] : undefined;
  const size = 18;
  const body = m.recalled ? (
    <Text style={{ color: colors.side, fontSize: 15 }}>{recalledText(mine, peer.name)}</Text>
  ) : m.file?.gone ? (
    <Text style={{ color: soft, fontSize: 15 }}>{`${mine ? "你" : peer.name}已經把這個檔案刪除（${m.file.name || m.body}）`}</Text>
  ) : m.kind === "text" ? (
    <Text style={{ color: ink, fontSize: size, lineHeight: size + 6 }}>
      {pieces(m.body, q).map((p, i) => (
        <Text
          key={i}
          {...(p.url ? { role: "link" as const, onPress: () => openUrl(p.url!) } : {})}
          style={{ fontSize: size, lineHeight: size + 6, color: p.hit !== undefined ? colors.mineText : p.url ? (mine ? chatMark.send : colors.link) : ink, textDecorationLine: p.url ? "underline" : "none", ...(p.hit === undefined ? {} : { backgroundColor: p.hit === now ? chatMark.now : chatMark.hit }), ...({ overflowWrap: "anywhere" } as object) }}
        >
          {p.text}
        </Text>
      ))}
    </Text>
  ) : m.kind === "contact" ? (
    <PersonCard person={m.person} name={m.person?.name ?? m.body} ink={ink} side={soft} onLong={menu} />
  ) : m.file && bare ? (
    <Media kind={m.kind as "image" | "video"} file={m.file} up={out && !out.why ? out.up : undefined} onOpen={() => acts.view(m)} onLong={menu} label={m.kind === "video" ? "播放影片" : "看大圖"} />
  ) : m.file ? (
    <FileCard file={m.file} up={out && !out.why ? out.up : undefined} ink={ink} side={soft} onOpen={() => acts.view(m)} onLong={menu} />
  ) : (
    <Text style={{ color: ink, fontSize: size }}>{m.body}</Text>
  );
  const picking = (pick === "yes" || pick === "no") && !m.recalled && !out;
  return (
    <View
      {...({ dataSet: { k, shot: k }, onContextMenu: (e: { preventDefault: () => void }) => (e.preventDefault(), picking || menu()) } as object)}
      style={[{ flexDirection: mine ? "row-reverse" : "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, paddingTop: first ? 12 : 3 }, flash ? { backgroundColor: "rgba(0,0,0,0.12)" } : null, noSelect(desk) as object]}
    >
      {mine ? null : <View style={{ width: sz(38), flexShrink: 0, alignSelf: "flex-start" }}>{first ? <Face peer={peer} size={36} href={peer.id.startsWith("@") ? undefined : `/people/${peer.id}`} /> : null}</View>}
      {/* 一定要縮得下去：旁邊還有頭像和時間，窄的視窗不讓的話整列會跑到畫面外面。 */}
      <View style={{ flexShrink: 1, minWidth: 0, maxWidth: desk ? 560 : "72%", alignItems: mine ? "flex-end" : "flex-start" }}>
        <Pressable
          ref={box}
          {...press}
          {...(Platform.OS === "web" ? ({ tabIndex: -1 } as object) : {})}
          style={{ maxWidth: "100%", borderRadius: 18, ...(bare ? {} : m.recalled ? { borderWidth: 1, borderColor: colors.side, paddingHorizontal: 13, paddingVertical: 6 } : { backgroundColor: back, paddingHorizontal: 13, paddingVertical: 8 }) }}
        >
          {m.reply ? (
            <Press label="看原本那一則" disabled={!m.reply.seq} onPress={() => acts.jump(m.reply!.seq)} onLongPress={menu} squeeze="none" style={{ borderLeftWidth: 3, borderLeftColor: soft, paddingLeft: 8, marginBottom: 6, ...(bare ? { backgroundColor: back, borderRadius: 8, padding: 8 } : {}) }}>
              <Text variant="caption" bold lines={1} style={{ color: ink }}>
                {m.reply.name}
              </Text>
              <Text lines={2} style={{ color: soft, fontSize: 15, lineHeight: 20 }}>
                {m.reply.seq ? m.reply.text : "原本那一則已經不在了"}
              </Text>
            </Press>
          ) : null}
          {body}
        </Pressable>
        {link ? <LinkCard url={link} colors={colors} onLong={menu} /> : null}
        {out?.why ? (
          <Text variant="caption" style={{ color: chatMark.bad, marginTop: 3 }}>
            {out.why}
          </Text>
        ) : null}
      </View>
      {out?.state === "fail" ? (
        <Press label="沒有傳出去，點一下選重傳或刪除" onPress={() => acts.fail(out)} hitSlop={10}>
          <Icon name="alert-circle" size={26} color={chatMark.bad} />
        </Press>
      ) : out ? (
        <Spinner size={14} color={colors.side} />
      ) : (
        <View style={{ flexShrink: 0, alignSelf: "stretch", justifyContent: "flex-end", alignItems: mine ? "flex-end" : "flex-start", paddingBottom: 1 }}>
          {pick === "off" && !m.recalled && !m.file?.gone && (m.kind !== "text" || link) ? (
            <View style={{ flex: 1, justifyContent: "center", paddingVertical: 4 }}>
              <Press label="分享" onPress={() => acts.share(m)} hitSlop={8} style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.pill }}>
                <Icon fixed name={shareIcon()} size={18} color={c.textOnAccent} />
              </Press>
            </View>
          ) : null}
          {m.by ? <Side color={colors.side}>{m.by}</Side> : null}
          {mine && read && !m.recalled ? <Side color={colors.side}>已讀</Side> : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            {m.bc ? <Icon fixed name="megaphone" size={12} color={colors.side} /> : null}
            <Side color={colors.side}>{clockText(m.at)}</Side>
          </View>
        </View>
      )}
      {picking ? (
        <Pressable aria-label={pick === "yes" ? "取消選這一則" : "選這一則"} role="checkbox" aria-checked={pick === "yes"} onPress={() => acts.pick(m.seq)} style={{ position: "absolute", inset: 0, justifyContent: "center", alignItems: mine ? "flex-start" : "flex-end", paddingHorizontal: 12 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: c.textOnAccent, backgroundColor: pick === "yes" ? c.accent : "rgba(0,0,0,0.15)", alignItems: "center", justifyContent: "center" }}>
            {pick === "yes" ? <Icon fixed name="checkmark" size={20} color={c.textOnAccent} /> : null}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
});
function Side({ children, color }: { children: string; color: string }) {
  return <Text style={{ color, fontSize: 11, lineHeight: 15 }}>{children}</Text>;
}
/** 日期膠囊。 */
export const DayPill = memo(function DayPill({ text, colors }: { text: string; colors: ChatColors }) {
  const { c } = useTheme();
  return (
    <View style={{ alignSelf: "center", marginTop: 14, marginBottom: 2, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3, backgroundColor: colors.pill }}>
      <Text style={{ color: c.textOnAccent, fontSize: 13, lineHeight: 18 }}>{text}</Text>
    </View>
  );
});
/** 「以下為尚未閱讀的訊息」。 */
export function NewLine({ colors }: { colors: ChatColors }) {
  const { c } = useTheme();
  return (
    <View {...({ dataSet: { k: "new" } } as object)} style={{ marginTop: 14, marginBottom: 4, paddingVertical: 4, alignItems: "center", backgroundColor: colors.pill }}>
      <Text style={{ color: c.textOnAccent, fontSize: 13, lineHeight: 18 }}>以下為尚未閱讀的訊息</Text>
    </View>
  );
}
