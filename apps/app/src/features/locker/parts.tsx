/** 雲端檔案的零件：誰看得到的小圖示、縮圖、一列檔案、一列資料夾。 */
import { memo, type ReactNode } from "react";
import { View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { Icon, IconButton, type IconName, Img, Press, shareIcon, Text } from "@kit/ui";
import { type LockerFile, type LockerFolder, type LockerLevel, levelText, levelWord } from "@shared/locker.ts";
import { fileKind } from "@shared/links.ts";
import { clock } from "@shared/time.ts";
import { AddButton } from "../lists/add.tsx";
import { fileIcon } from "../studio/pics.ts";
import { filePath, isTile, lineOf, type SortBy, tabOf } from "./core.ts";

/** 誰看得到的圖示（名字寫在共用格式裡，伺服器的 LINE 卡片也用同一份）。 */
export const levelIcon = (l: LockerLevel): IconName => levelText(l).icon as IconName;

const cap = (min: number, v: number, max: number): number => Math.round(Math.max(min, Math.min(max, v)));

/** 縮圖左上角：誰看得到。每一種大小都看得到這個記號。 */
export function LevelMark({ level, size }: { level: LockerLevel; size: number }) {
  return (
    <View aria-label={levelText(level).title} style={{ width: size, height: size, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.55)" }}>
      <Icon name={levelIcon(level)} size={size * 0.64} color="white" fixed />
    </View>
  );
}

export type TileProps = {
  file: LockerFile;
  /** 這一格多寬。 */
  w: number;
  /** 一張一張看：照原本的形狀完整顯示，不裁切。 */
  whole?: boolean;
  /** 正在複選：true＝選了、false＝還沒選。 */
  picked?: boolean;
  onPick: (f: LockerFile) => void;
  /** 可以長按開始複選（只有能整理的人）。 */
  hold: boolean;
};
export const Tile = memo(function Tile({ file: f, w, whole, picked, onPick, hold }: TileProps) {
  const { c } = useTheme();
  const picking = picked !== undefined;
  const video = tabOf(f) === "video";
  const mark = cap(11, w * 0.22, 22);
  const small = w < 84;
  const own = f.width && f.height ? Math.max(0.55, Math.min(2.4, f.width / f.height)) : video ? 16 / 9 : 1;
  return (
    <View {...({ dataSet: { file: f.id } } as object)} style={{ flex: 1 }}>
      <Press
        squeeze="row"
        role={picking ? "checkbox" : "link"}
        aria-checked={picked}
        label={`${picking ? "選" : ""}${fileKind(f.kind).label}：${f.name}`}
        {...(picking ? { onPress: () => onPick(f) } : { href: filePath(f.id) })}
        onLongPress={hold ? () => onPick(f) : undefined}
        delayLongPress={350}
        style={{ borderRadius: whole ? 12 : w < 60 ? 2 : 6, overflow: "hidden", backgroundColor: c.surfaceMuted, opacity: picking && !picked ? 0.82 : 1 }}
      >
        <Img src={f.thumb} w={w} ratio={whole ? own : 1} alt={f.name}>
          <View style={{ position: "absolute", top: small ? 3 : 5, left: small ? 3 : 5 }}>
            <LevelMark level={f.level} size={mark} />
          </View>
          {video ? (
            <View style={{ position: "absolute", bottom: small ? 3 : 5, right: picking ? cap(18, w * 0.3, 32) : small ? 3 : 5, flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 99, backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: small ? 3 : 6, paddingVertical: small ? 3 : 2 }}>
              <Icon name="play" size={small ? cap(9, w * 0.17, 16) : 12} color="white" fixed />
              {small || !f.seconds ? null : (
                <Text fixed style={{ color: "white", fontSize: 12, lineHeight: 16, fontWeight: "700" }}>
                  {clock(f.seconds)}
                </Text>
              )}
            </View>
          ) : null}
          {picking ? (
            <View style={{ position: "absolute", right: small ? 2 : 5, bottom: small ? 2 : 5, borderRadius: 99, backgroundColor: picked ? c.gold : "rgba(0,0,0,0.45)" }}>
              <Icon name={picked ? "checkmark-circle" : "ellipse-outline"} size={cap(16, w * 0.26, 28)} color={picked ? c.ink : "white"} fixed />
            </View>
          ) : null}
        </Img>
        {whole ? (
          <Text bold lines={2} style={{ paddingHorizontal: 12, paddingVertical: 9 }}>
            {f.name}
          </Text>
        ) : null}
      </Press>
    </View>
  );
});

/** 一列左邊的小圖：有預覽圖就放圖，沒有就放種類的圖示。 */
export function Pic({ file: f, size = 44 }: { file: Pick<LockerFile, "kind" | "thumb" | "name">; size?: number }) {
  const { c, tint } = useTheme();
  const [icon, color] = fileIcon(f.kind);
  if (f.thumb)
    return (
      <View style={{ width: size, height: size, flexShrink: 0 }}>
        <Img src={f.thumb} w={size} fill radius={10} alt="" />
      </View>
    );
  return (
    <View style={{ width: size, height: size, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }}>
      <Icon name={icon} size={size * 0.6} color={tint(color)} fixed />
    </View>
  );
}
type RowProps = {
  file: LockerFile;
  by: SortBy;
  picked?: boolean;
  onPick: (f: LockerFile) => void;
  hold: boolean;
  onMenu: (f: LockerFile) => void;
  onShare: (f: LockerFile) => void;
  /** 搜尋結果：在哪裡找到的（內文、位置），放在名稱下面。 */
  note?: string;
};
export const FileRow = memo(function FileRow({ file: f, by, picked, onPick, hold, onMenu, onShare, note }: RowProps) {
  const { c, sp } = useTheme();
  // 手機把位子留給檔名：分享收在「⋯」裡（檔案頁的工具列也有）。
  const wide = useLayout().width >= 560;
  const picking = picked !== undefined;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: c.border }}>
      <Press
        squeeze="row"
        role={picking ? "checkbox" : "link"}
        aria-checked={picked}
        label={`${picking ? "選" : ""}${fileKind(f.kind).label}：${f.name}`}
        {...(picking ? { onPress: () => onPick(f) } : { href: filePath(f.id) })}
        onLongPress={hold ? () => onPick(f) : undefined}
        delayLongPress={350}
        style={{ flex: 1, minWidth: 0, minHeight: 64, flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(8) }}
      >
        <Pic file={f} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text lines={2} style={{ fontWeight: "600" }}>
            {f.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name={levelIcon(f.level)} size={12} color={c.textMuted} />
            <Text variant="caption" tone="muted" lines={note ? 2 : 1} style={{ flex: 1 }}>
              {note || lineOf(f, by)}
            </Text>
          </View>
        </View>
        {picking ? <Icon name={picked ? "checkmark-circle" : "ellipse-outline"} size={26} color={picked ? c.accent : c.textMuted} /> : null}
      </Press>
      {picking ? null : (
        <View style={{ flexDirection: "row" }}>
          <AddButton what={{ kind: "file", id: f.id }} title={f.name} />
          {wide ? <IconButton icon={shareIcon()} label={`分享「${f.name}」`} onPress={() => onShare(f)} /> : null}
          <IconButton icon="ellipsis-horizontal" label={`「${f.name}」更多`} onPress={() => onMenu(f)} />
        </View>
      )}
    </View>
  );
});

export function FolderRow({ folder: d, say, href, onPress, onMenu, right }: { folder: LockerFolder | (Pick<LockerFolder, "id" | "name" | "n"> & { level?: undefined }); /** 取代「誰看得到」的小字。 */ say?: string; href?: string; onPress?: () => void; onMenu?: () => void; right?: ReactNode }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: c.border }}>
      <Press squeeze="row" href={href} onPress={onPress} label={`資料夾：${d.name}，${d.n} 個檔案`} style={{ flex: 1, minWidth: 0, minHeight: 56, flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(6) }}>
        <View style={{ width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
          <Icon name="folder" size={25} color={c.accentText} fixed />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={1}>
            {d.name}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {`${d.n} 個・${say ?? (d.level ? levelWord(d).short : "")}`}
          </Text>
        </View>
      </Press>
      {right}
      {onMenu ? <IconButton icon="ellipsis-horizontal" label={`資料夾「${d.name}」更多`} onPress={onMenu} /> : null}
    </View>
  );
}
export { isTile };
