/** 檔案的兩種樣子：圖片格、一列一列。點了直接打開；「⋯」是其他可以做的事。 */
import { memo } from "react";
import { View, type ViewStyle } from "react-native";
import { whyShut } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BY_WORD, byWord, fromPic, Icon, IconButton, Img, Press, Text } from "@kit/ui";
import type { DepotFile } from "@shared/depot.ts";
import { fileKind } from "@shared/links.ts";
import { clock } from "@shared/time.ts";
import { factsOf as plain } from "../admin/files/part.ts";
import { FilePic } from "../admin/files/pics.tsx";
import { fileIcon } from "../studio/pics.ts";
import { openFile } from "./acts.ts";
import { goOf } from "./core.ts";

type Props = {
  f: DepotFile;
  w: number;
  /** 正在選檔案時才有。 */
  picked?: boolean;
  onPick: (f: DepotFile) => void;
  onMore: (f: DepotFile) => void;
  /** 長按開始選（可以整理的人）。 */
  hold: boolean;
};
function tap({ f, picked, onPick, hold }: Props) {
  if (picked !== undefined) return { role: "checkbox" as const, "aria-checked": picked, label: `選：${f.name}`, onPress: () => onPick(f) };
  const href = goOf(f);
  return { label: `${fileKind(f.kind).label}：${f.name}${f.lock ? `（${whyShut(f.lock)}）` : ""}`, ...(href ? { href } : { onPress: () => openFile(f) }), onLongPress: hold ? () => onPick(f) : undefined, delayLongPress: 350 };
}
/** 「2.3 MB」「4 頁」不要從中間換行。 */
const factsOf = (f: DepotFile): string => plain(f).replace(/(\d) (?=[KMG]?B|頁)/g, "$1\u00A0");
const DARK = "rgba(0,0,0,.62)";

/** 超級管理員分辨用：這個檔案放在 NAS（一般會員的資料裡沒有這一欄）。 */
function NasMark({ style }: { style: ViewStyle }) {
  return (
    <View accessible accessibilityLabel="來自 NAS" style={[{ width: 22, height: 22, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: DARK }, style]}>
      <Icon name="server-outline" size={13} color="white" fixed />
    </View>
  );
}
export const FileCard = memo(function FileCard(p: Props) {
  const { c, tint, sp, sz } = useTheme();
  const strip = sz(30);
  const { f, w, picked } = p;
  const [icon, color] = fileIcon(f.kind);
  const high = Math.round(w * 0.75);
  const fill = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" } as const;
  return (
    <View style={{ width: w, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: picked ? c.accent : c.border, backgroundColor: c.surface }}>
      <Press squeeze="row" {...tap(p)}>
        <View style={{ width: "100%", height: high }}>
          <Img
            {...fromPic(f.pic)}
            w={w}
            fill
            fallback={
              <View style={{ ...fill, backgroundColor: c.surfaceMuted }}>
                <Icon name={icon} size={52} color={tint(color)} />
              </View>
            }
          />
          <View style={{ position: "absolute", top: 7, right: 7, flexDirection: "row", alignItems: "center", gap: 4, minHeight: 25, paddingHorizontal: 8, borderRadius: 999, backgroundColor: DARK }}>
            <Icon name={icon} size={14} color="white" fixed />
            <Text fixed="label" bold style={{ fontSize: 12.5, lineHeight: 17, color: "white" }}>
              {f.seconds ? clock(f.seconds) : fileKind(f.kind).label}
            </Text>
          </View>
          {f.nas ? <NasMark style={{ position: "absolute", left: 7, bottom: 7 }} /> : null}
          {picked !== undefined || f.lock ? (
            <View style={{ position: "absolute", top: 7, left: 7, width: 27, height: 27, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: picked ? c.accent : DARK }}>
              <Icon name={picked === undefined ? "lock-closed" : picked ? "checkmark" : "ellipse-outline"} size={16} color="white" fixed />
            </View>
          ) : null}
        </View>
        <View style={{ paddingTop: (f.lesson ? strip : 0) + sp(8), paddingLeft: sp(11), paddingRight: 44, paddingBottom: sp(10), minHeight: (f.lesson ? strip : 0) + sp(66) }}>
          <Text bold variant="callout" lines={2} style={BY_WORD}>
            {byWord(f.name)}
          </Text>
          <Text variant="tiny" tone="muted" lines={2}>
            {f.inText ? `裡面有「${f.inText}」` : factsOf(f)}
          </Text>
        </View>
      </Press>
      {f.lesson ? (
        <Press squeeze="none" label={`去這一堂：${f.lesson.title}`} href={f.lesson.path} style={{ position: "absolute", top: high, left: 0, right: 0, height: strip, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: sp(10), backgroundColor: c.accent }}>
          <Icon name="school" size={14} color={c.textOnAccent} fixed />
          <Text fixed="label" bold lines={1} style={{ flex: 1, fontSize: 13, lineHeight: 18, color: c.textOnAccent }}>
            {f.lesson.course}
          </Text>
          <Icon name="chevron-forward" size={14} color={c.textOnAccent} fixed />
        </Press>
      ) : null}
      {picked === undefined ? (
        <View style={{ position: "absolute", right: 0, top: high + (f.lesson ? strip : 0) }}>
          <IconButton icon="ellipsis-vertical" label={`${f.name}：更多`} onPress={() => p.onMore(f)} size={20} />
        </View>
      ) : null}
    </View>
  );
});

export const FileLine = memo(function FileLine(p: Props) {
  const { c, sp } = useTheme();
  const { f, picked } = p;
  // 手機一列兩欄：小圖小一點、只寫檔名和一行小字；「⋯」在縮圖和檔案自己那一頁都有。
  const slim = p.w < 280;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Press squeeze="row" {...tap(p)} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(slim ? 8 : 12), paddingVertical: sp(slim ? 7 : 9) }}>
        {picked !== undefined ? <Icon name={picked ? "checkmark-circle" : "ellipse-outline"} size={24} color={picked ? c.accent : c.textMuted} /> : null}
        <View>
          <FilePic f={f} w={slim ? 48 : 76} />
          {f.nas ? <NasMark style={{ position: "absolute", left: 2, bottom: 2 }} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text bold variant="callout" lines={2} style={BY_WORD}>
            {byWord(f.name)}
          </Text>
          {slim ? null : <Text variant="caption" tone="muted" lines={1}>
            {f.lesson ? `《${f.lesson.course}》${f.lesson.title === f.lesson.course ? "" : f.lesson.title}` : "直接放進來的"}
          </Text>}
          <Text variant="tiny" tone={f.lock ? "warning" : "muted"} lines={f.inText ? 2 : 1}>
            {f.lock ? whyShut(f.lock) : f.inText ? `裡面有「${f.inText}」` : factsOf(f)}
          </Text>
        </View>
      </Press>
      {picked === undefined && !slim ? <IconButton icon="ellipsis-vertical" label={`${f.name}：更多`} onPress={() => p.onMore(f)} size={22} /> : null}
    </View>
  );
});
