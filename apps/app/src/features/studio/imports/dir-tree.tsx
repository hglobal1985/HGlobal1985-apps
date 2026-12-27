/** 雲端資料夾裡的每一個資料夾，不論幾層都列出來：右邊的圈是整個要、不要；點名稱打開看裡面的檔案（杜杜龍 2026-12-27）。 */
import { type ReactNode, useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Icon, Press, Text } from "@kit/ui";
import { type DirPick, type DirRow, dirPath, dirRows, flipDir, type FoundDir } from "@shared/import-dirs.ts";
import type { FoundItem } from "@shared/imports.ts";

type Tree = { items: readonly FoundItem[]; dirs: readonly FoundDir[]; /** 照檔案類型、標題篩過的。 */ shown: readonly FoundItem[]; pick: DirPick; had: (x: FoundItem) => boolean };
const useRows = ({ dirs, shown, pick, had }: Tree) => useMemo(() => dirRows(dirs, shown, pick, had), [dirs, shown, pick, had]);
/** 一個資料夾先列幾個檔案；檔案太多時，資料夾先收起來。 */
const [FIRST, MANY] = [30, 60];

/** 編輯教材時的整棵樹：資料夾和裡面的檔案。 */
export function DirTree({ onPick, file, ...t }: Tree & { onPick?: (p: DirPick) => void; file: (x: FoundItem) => ReactNode }) {
  const { sp } = useTheme();
  const rows = useRows(t);
  const [shut, setShut] = useState<ReadonlySet<string>>(() => new Set(t.shown.length > MANY ? t.dirs.map((d) => d.id) : []));
  const [full, setFull] = useState<ReadonlySet<string>>(new Set());
  const flip = (id: string) => setShut((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));
  return (
    <View style={{ gap: sp(4) }}>
      {rows.map((d) => {
        if (dirPath(t.dirs, d.id).slice(0, -1).some((x) => shut.has(x))) return null;
        const open = !shut.has(d.id);
        const list = full.has(d.id) ? d.own : d.own.slice(0, FIRST);
        return (
          <View key={d.id}>
            <Head d={d} open={open} onOpen={d.state === "ok" ? () => flip(d.id) : undefined} onFlip={onPick ? (on) => onPick(flipDir(t.items, t.dirs, t.pick, d.id, on)) : undefined} />
            {open && list.length ? (
              <View style={{ paddingLeft: indent(d.depth, sp(16)) + sp(10), gap: sp(4) }}>
                {list.map(file)}
                {list.length < d.own.length ? <Button size="small" variant="secondary" label={`看全部 ${d.own.length} 個`} onPress={() => setFull(new Set([...full, d.id]))} /> : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
/** 收件匣上的簡短版：只有資料夾，一眼看到裡面還有哪些，直接勾。 */
export function DirPicks({ onPick, onMore, ...t }: Tree & { onPick: (p: DirPick) => void; onMore: () => void }) {
  const { sp } = useTheme();
  const rows = useRows(t);
  const list = rows.length > 9 ? rows.slice(0, 8) : rows;
  return (
    <View style={{ gap: sp(2) }}>
      <Text variant="callout" bold>
        要加哪些資料夾
      </Text>
      {list.map((d) => (
        <Head key={d.id} d={d} onFlip={(on) => onPick(flipDir(t.items, t.dirs, t.pick, d.id, on))} />
      ))}
      {list.length < rows.length ? <Button size="small" variant="secondary" label={`還有 ${rows.length - list.length} 個資料夾，打開來挑`} onPress={onMore} /> : null}
    </View>
  );
}
/** 太深的不再往右縮，才放得下名稱。 */
const indent = (depth: number, step: number): number => Math.min(depth, 4) * step;
const says = (d: DirRow<FoundItem>): string =>
  d.state === "shut" ? "共用沒有開放，讀不到" : d.state === "empty" ? "讀到是空的" : !d.n ? "沒有可以加的檔案" : d.on === d.n ? `${d.n} 個檔案` : d.on ? `${d.n} 個檔案，加 ${d.on} 個` : `${d.n} 個檔案，都不加`;

function Head({ d, open, onOpen, onFlip }: { d: DirRow<FoundItem>; open?: boolean; onOpen?: () => void; onFlip?: (on: boolean) => void }) {
  const { c, sz, sp, tint } = useTheme();
  const can = !!onFlip && d.n > 0;
  const bad = d.state !== "ok";
  const flip = can ? () => onFlip(d.on < d.n) : undefined;
  const mark = d.on === d.n ? "ph-check-circle-fill" : d.on ? "ph-minus-circle-fill" : "ph-circle";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: indent(d.depth, sp(16)), opacity: !bad && !d.on ? 0.6 : 1 }}>
      <Press squeeze="row" label={onOpen ? `${d.name}，${open ? "收起" : "打開"}` : d.name} disabled={!onOpen && !flip} onPress={onOpen ?? flip} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(48) }}>
        {onOpen ? <Icon name={open ? "ph-caret-down-bold" : "ph-caret-right-bold"} size={16} color={c.textMuted} /> : null}
        <Icon name={open ? "ph-folder-open-fill" : "ph-folder-fill"} size={24} color={bad ? c.textMuted : tint("blue")} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={2} style={{ lineHeight: 20 }}>
            {d.name}
          </Text>
          <Text variant="caption" tone={d.state === "shut" ? "warning" : "muted"} lines={2}>
            {says(d)}
          </Text>
        </View>
      </Press>
      {flip ? (
        <Press role="checkbox" aria-checked={d.on === d.n ? true : d.on ? "mixed" : false} label={`${d.name}整個要加`} onPress={flip} style={{ width: sz(48), height: sz(48), alignItems: "flex-end", justifyContent: "center" }}>
          <Icon name={mark} size={26} color={d.on ? c.accent : c.textMuted} />
        </Press>
      ) : null}
    </View>
  );
}
/** 有資料夾讀不到、或讀到是空的：說清楚可能是剛開共用，按一下再讀。 */
export function DirAgain({ dirs, busy, onAgain }: { dirs: readonly FoundDir[]; busy?: boolean; onAgain: () => void }) {
  const { c, sp } = useTheme();
  const [shut, none] = (["shut", "empty"] as const).map((k) => dirs.filter((d) => d.state === k).length) as [number, number];
  if (!shut && !none) return null;
  return (
    <View style={{ gap: sp(8), padding: sp(12), borderRadius: 12, backgroundColor: c.surfaceMuted }}>
      <Text variant="callout">
        {[shut ? `${shut} 個資料夾讀不到` : "", none ? `${none} 個資料夾讀到是空的` : ""].filter(Boolean).join("，")}。如果剛剛才打開共用，Google 要等一下才會開到裡面的資料夾，過一分鐘再讀一次就會出現。
      </Text>
      <Button size="small" variant="secondary" icon="ph-arrow-clockwise-bold" label="再讀一次" loading={busy} onPress={onAgain} />
    </View>
  );
}
