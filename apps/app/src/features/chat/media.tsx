/** 訊息裡的照片、影片、檔案、名片、網址小卡。 */
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Icon, Img, Press, Spinner, Text, type IconName } from "@kit/ui";
import type { ChatFile, ChatLink, ChatMsg, ChatPeer } from "@shared/chat.ts";
import { clock } from "@shared/time.ts";
import { sizeText } from "@shared/text.ts";
import { mediaBox } from "./core.ts";
import { Face } from "./face.tsx";
import type { ChatColors } from "./look.ts";
import { openUrl } from "./open-url.ts";

/** 照片、影片：大小先留好，載好了不會跳。up＝還在上傳，0～1。 */
export function Media({ kind, file, up, onOpen, onLong, label }: { kind: "image" | "video"; file: ChatFile; up?: number; onOpen: () => void; onLong?: () => void; label: string }) {
  const { c } = useTheme();
  const { w, h } = mediaBox(file.ratio);
  return (
    <Press label={label} onPress={onOpen} onLongPress={onLong} squeeze="none" style={{ width: w, height: h, maxWidth: "100%", borderRadius: 16, overflow: "hidden", backgroundColor: "rgba(0,0,0,0.12)" }}>
      {file.thumb || kind === "image" ? <Img src={file.thumb ?? file.url} w={w} fill clear alt={label} fallback="none" /> : null}
      {kind === "video" && up === undefined ? (
        <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", paddingLeft: 3 }}>
            <Icon fixed name="play" size={28} color={c.textOnAccent} />
          </View>
        </View>
      ) : null}
      {file.seconds && up === undefined ? <Tag text={clock(file.seconds)} /> : null}
      {up === undefined ? null : (
        <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "rgba(0,0,0,0.35)" }}>
          <Spinner color={c.textOnAccent} />
          <Text fixed bold style={{ color: c.textOnAccent, fontSize: 13 }}>
            {up >= 1 ? "快好了…" : `${Math.round(up * 100)}%`}
          </Text>
        </View>
      )}
    </Press>
  );
}
function Tag({ text }: { text: string }) {
  const { c } = useTheme();
  return (
    <View style={{ position: "absolute", right: 6, bottom: 6, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: "rgba(0,0,0,0.6)" }}>
      <Text fixed style={{ color: c.textOnAccent, fontSize: 12, lineHeight: 16 }}>
        {text}
      </Text>
    </View>
  );
}
const iconOf = (name: string, kind: ChatFile["kind"]): IconName =>
  kind === "audio" ? "musical-notes" : kind === "link" ? "link" : /\.(xlsx?|csv|ods|numbers)$/i.test(name) ? "grid" : /\.(pptx?|key|odp)$/i.test(name) ? "easel" : /\.(zip|rar|7z)$/i.test(name) ? "archive" : "document-text";
/** 文件、錄音：圖示＋檔名＋大小。 */
export function FileCard({ file, up, ink, side, onOpen, onLong }: { file: ChatFile; up?: number; ink: string; side: string; onOpen: () => void; onLong?: () => void }) {
  const { c } = useTheme();
  return (
    <Press label={`打開 ${file.name}`} onPress={onOpen} onLongPress={onLong} squeeze="none" style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, maxWidth: 260 }}>
      <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: "rgba(0,0,0,0.08)", alignItems: "center", justifyContent: "center" }}>
        {up === undefined ? <Icon fixed name={iconOf(file.name, file.kind)} size={24} color={ink} /> : <Spinner color={c.accent} />}
      </View>
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text bold lines={2} style={{ color: ink }}>
          {file.name}
        </Text>
        <Text variant="caption" style={{ color: side }}>
          {up === undefined ? [file.size ? sizeText(file.size) : "", file.seconds ? clock(file.seconds) : ""].filter(Boolean).join("・") || "點一下打開" : up >= 1 ? "快好了…" : `上傳中 ${Math.round(up * 100)}%`}
        </Text>
      </View>
    </Press>
  );
}
/** 好友名片。 */
export function PersonCard({ person, name, ink, side, onLong }: { person: ChatPeer | undefined; name: string; ink: string; side: string; onLong?: () => void }) {
  return (
    <Press label={`查看 ${name}`} disabled={!person} onPress={() => person && go(`/people/${person.id}`)} onLongPress={onLong} squeeze="none" style={{ width: 240, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64 }}>
      <Face fixed peer={person ?? { id: "", name, avatar: null, badge: null }} size={56} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold lines={2} style={{ color: ink }}>
          {name}
        </Text>
        <Text variant="caption" style={{ color: side }}>
          {person ? "查看個人檔案" : "找不到這位會員"}
        </Text>
      </View>
    </Press>
  );
}
/** 網址的預覽小卡；沒有內容就不佔位置。 */
export function LinkCard({ url, colors, onLong }: { url: string; colors: ChatColors; onLong?: () => void }) {
  const { c } = useTheme();
  const { data } = useApi<{ card: ChatLink | null }>(withQuery("/chat/link", { u: url }), { fresh: 3600 });
  const card = data?.card;
  if (!card?.title) return null;
  return (
    <Press label={card.title} onPress={() => openUrl(card.url)} onLongPress={onLong} squeeze="none" style={{ marginTop: 4, width: 280, maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, overflow: "hidden", backgroundColor: colors.theirs, borderLeftWidth: 3, borderLeftColor: c.accent, padding: 8, minHeight: 72 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="callout" bold lines={2} style={{ color: colors.theirsText }}>
          {card.title}
        </Text>
        <Text variant="caption" lines={1} style={{ color: colors.hint }}>
          {card.site}
        </Text>
      </View>
      {card.image ? (
        <View style={{ width: 56, height: 56, borderRadius: 8, overflow: "hidden", backgroundColor: colors.field }}>
          <Img src={card.image} w={56} fill clear alt="" />
        </View>
      ) : null}
    </Press>
  );
}
/** 這一則可以整張打開看（照片、影片）。 */
export const isPic = (m: ChatMsg): boolean => !m.recalled && !!m.file && !m.file.gone && (m.kind === "image" || m.kind === "video") && !!(m.file.url ?? m.file.thumb);
