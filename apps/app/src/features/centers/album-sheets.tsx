/** 中心相簿整理用的面板：誰看得到、改活動日期、挑封面、這一本的設定（album.tsx 用）。功能一律一格一格、一列三個（kit 的 SheetGrid，杜杜龍 2027-01-01）。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, CardGrid, DateSelect, EditSheet, type GridItem, Icon, Img, fromPic, Press, SheetGrid, shareIcon, Text, useSheetDismiss } from "@kit/ui";
import { PHOTO_SCOPE_TEXT, PHOTO_SCOPES, type PhotoScope } from "@shared/gate.ts";
import type { CenterAlbum as Album, Photo, Poster } from "@shared/walk/center.ts";
import { scopeIcon } from "../share/scope-mark.tsx";

/** 誰看得到：五種身分，第六格是另外的開關「中心封面不顯示」，兩件事可以同時設。off＝null：選的這幾個有的開、有的沒開。 */
export function ScopeSheet({ title, sub, now, off, onPick, onOff, onClose }: { title: string; sub?: string; now: PhotoScope | null; off: boolean | null; onPick: (s: PhotoScope) => void; onOff: (off: boolean) => void; onClose: () => void }) {
  return (
    <BottomSheet title={title} subtitle={sub} onClose={onClose}>
      <SheetGrid
        items={[
          ...PHOTO_SCOPES.map((k): GridItem => ({ key: k, label: PHOTO_SCOPE_TEXT[k].title, sub: PHOTO_SCOPE_TEXT[k].sub, icon: scopeIcon(k), on: now === k, act: () => onPick(k) })),
          { key: "off", label: "中心封面不顯示", sub: off ? "已經不放在封面；再按一次恢復" : "相簿裡照樣看得到", icon: "eye-off-outline", on: !!off, act: () => onOff(!off) },
        ]}
      />
    </BottomSheet>
  );
}
/** 改活動日期：選的每一張都改成同一天；清空＝回到自動找的那一天（拍攝時間、圖上寫的、上傳那天）。 */
export function DaySheet({ n, first, onSave, onClose }: { n: number; first: string | null; onSave: (on: string) => Promise<boolean>; onClose: () => void }) {
  const [on, setOn] = useState(first);
  return (
    <EditSheet title="修改活動日期" subtitle={n > 1 ? `這 ${n} 張都改成同一天` : undefined} dirty={on !== first} always onSave={() => onSave(on ?? "")} onClose={onClose}>
      <DateSelect label="活動日期" value={on} onChange={setOn} clearable hint="清空就回到自動找的那一天：拍攝時間、圖上寫的日期、上傳那天。照片檔案裡的拍攝時間不會被改掉。" />
    </EditSheet>
  );
}
/** 挑這一本的封面。 */
export function CoverSheet({ a, list, ratio, onPick, onClose }: { a: Album; list: readonly (Photo | Poster)[]; ratio: number; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <BottomSheet title={`「${a.title}」的封面`} subtitle="按一張就換好；沒有挑的話，用最前面的那一張" tall onClose={onClose}>
      <Covers a={a} list={list} ratio={ratio} onPick={onPick} />
    </BottomSheet>
  );
}
function Covers({ a, list, ratio, onPick }: { a: Album; list: readonly (Photo | Poster)[]; ratio: number; onPick: (id: string) => void }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  const now = list.find((p) => p.id === a.cover)?.id ?? "";
  const cell = (id: string, label: string, pic: Photo["pic"] | null) => (
    <Press key={id} squeeze="row" label={label} aria-pressed={now === id} onPress={() => close(() => onPick(id))} style={{ borderRadius: 10, borderWidth: 3, borderColor: now === id ? c.gold : "transparent", overflow: "hidden" }}>
      {pic ? (
        <Img {...fromPic(pic)} w={120} ratio={ratio} />
      ) : (
        <View style={{ aspectRatio: ratio, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: c.accentSoft }}>
          <Icon name="refresh" size={sz(26)} color={c.accentText} />
          <Text variant="callout" bold center>
            自動
          </Text>
        </View>
      )}
      {now === id ? (
        <View style={{ position: "absolute", top: 4, right: 4, borderRadius: 99, backgroundColor: c.gold }}>
          <Icon name="checkmark-circle" size={24} color={c.ink} />
        </View>
      ) : null}
    </Press>
  );
  return (
    <CardGrid min={96} gap={sp(6)}>
      {[cell("", "自動：最前面的那一張", null), ...list.map((p, i) => cell(p.id, `第 ${i + 1} 張當封面`, p.pic))]}
    </CardGrid>
  );
}
export type AlbumAct = "share" | "level" | "name" | "cover" | "sort" | "drop";
/** 一本相簿自己的功能。 */
export function AlbumMenu({ a, n, onAct, onClose }: { a: Album; n: number; onAct: (x: AlbumAct) => void; onClose: () => void }) {
  const few = n ? undefined : "這本還沒有照片";
  const item = (key: AlbumAct, label: string, icon: GridItem["icon"], more: Partial<GridItem> = {}): GridItem => ({ key, label, icon, act: () => onAct(key), ...more });
  return (
    <BottomSheet title={a.title} subtitle={`${n} 張`} onClose={onClose}>
      <SheetGrid
        items={[
          item("level", "誰看得到", "eye-outline", { sub: "裡面的照片一起改" }),
          item("cover", "換封面", "image-outline", { why: few }),
          item("name", "改名", "create-outline"),
          item("sort", "排序", "swap-vertical", { why: n > 1 ? undefined : "不到兩張，不用排" }),
          item("share", "分享", shareIcon()),
          item("drop", "刪除相簿", "trash-outline", { danger: true, sub: "照片會留著" }),
        ]}
      />
    </BottomSheet>
  );
}
