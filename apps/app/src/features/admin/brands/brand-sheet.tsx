/** 一個品牌：名稱、標誌、淺色和深色畫面的底色、封面照片、搜尋時的其他說法。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, Field, flashText, FormBlock, fromPic, Img, ListRow, pickImages, Text, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import type { BrandDoc, BrandEdit } from "@shared/studio-api.ts";
import { type Place, sendImage } from "../../studio/art.tsx";
import { Many } from "../../studio/many.tsx";
import { useOptions } from "../../studio/parts.tsx";
import { picOf } from "../../studio/pics.ts";
import { ColorDots } from "../parts/color-dots.tsx";
import { BRANDS } from "./index.tsx";
import { LogoBox } from "./logo-box.tsx";

// 規矩例外：這些是標誌後面的底色（內容），不是畫面的配色。
const LIGHT = ["#FFFFFF", "#F5F1E8", "#E6F0EA", "#E3EDF7", "#FBE9E7", "#111111", "#0E5E3C", "#1F3A6E"];
// 規矩例外：同上，深色畫面用的。
const DARK = ["#1B1F1E", "#36363B", "#364A42", "#22304A", "#3A2A2A", "#000000", "#FFFFFF"];
const fresh = () => refresh(BRANDS, "/find", "/brands", "/studio/options", "/admin/cards");
export default function BrandSheet({ x, onClose }: { x: BrandEdit; onClose: () => void }) {
  const [v, setV] = useState(x.doc);
  const set = (patch: Partial<BrandDoc>) => setV((old) => ({ ...old, ...patch }));
  const save = async () => {
    try {
      const { undo } = await api<{ undo: UndoInfo | null }>("PUT", `${BRANDS}/${x.id}`, { ver: x.ver, change: v });
      void fresh();
      if (undo) undoBar(undo, fresh);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <EditSheet tall title={x.doc.name} subtitle={`${x.lessons} 支教材`} dirty={JSON.stringify(v) !== JSON.stringify(x.doc)} why={v.name.trim() ? undefined : "品牌名稱不可以空白"} onSave={save} onClose={onClose}>
      <Field label="品牌名稱" value={v.name} onChange={(name) => set({ name })} max={40} />
      <Logo id={x.id} v={v} set={set} />
      <Photo id={x.id} v={v} set={set} />
      <Words v={v} set={set} />
      {x.card ? <ListRow icon="ph-note-pencil" title="編輯品牌卡裡的教材" subtitle="新品特惠、產品示範、宣傳短片…" href={`/studio/${x.card.id}`} /> : null}
      <Remove x={x} />
    </EditSheet>
  );
}
type Part = { v: BrandDoc; set: (patch: Partial<BrandDoc>) => void };
/** 選一張圖上傳；失敗會說原因。 */
function useSend(place: Place, id: string, done: (key: string) => void): [busy: boolean, run: () => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const [p] = await pickImages({ max: place === "logo" ? 1200 : 2000 });
    if (!p) return;
    setBusy(true);
    try {
      done((await sendImage(place, id, p.file)).key);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
      p.forget();
    }
  };
  return [busy, run];
}
function Logo({ id, v, set }: Part & { id: string }) {
  const { sp } = useTheme();
  const [busy, send] = useSend("logo", id, (logo) => set({ logo }));
  return (
    <FormBlock title="標誌" hint="去背的 PNG 最好看。四周會自動留白，整個放進框裡。">
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        {(["light", "dark"] as const).map((k) => (
          <View key={k} style={{ flex: 1, gap: sp(4) }}>
            <LogoBox doc={v} w={170} look={k} />
            <Text variant="caption" tone="muted" center>
              {k === "light" ? "淺色畫面" : "深色畫面"}
            </Text>
          </View>
        ))}
      </View>
      <Button fullWidth variant="secondary" icon="image-outline" loading={busy} label={v.logo ? "換一張標誌" : "上傳標誌"} onPress={() => void send()} />
      <ColorDots label="淺色畫面的底色" list={LIGHT} value={v.bgColor} onChange={(bgColor) => set({ bgColor })} />
      <Code value={v.bgColor} onChange={(bgColor) => set({ bgColor })} label="淺色畫面自己填色碼" />
      <ColorDots label="深色畫面的底色" list={DARK} none="和淺色一樣" value={v.bgColorDark} onChange={(bgColorDark) => set({ bgColorDark })} />
      <Code value={v.bgColorDark} onChange={(bgColorDark) => set({ bgColorDark })} label="深色畫面自己填色碼" />
    </FormBlock>
  );
}
/** 自己填色碼：六個英數字都對了才換。 */
function Code({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [own, setOwn] = useState<string | null>(null);
  const text = own ?? value;
  const good = (t: string) => /^#[0-9a-f]{6}$/i.test(t);
  const type = (t: string) => {
    const next = `#${t.replace(/[^0-9a-f]/gi, "").slice(0, 6)}`.toUpperCase();
    setOwn(good(next) ? null : next);
    if (good(next)) onChange(next);
  };
  // 規矩例外：舉例用的字，不是畫面的配色。
  return <Field label={label} value={text} onChange={type} max={7} placeholder="#1B1F1E" error={own && own !== "#" ? "要 # 加六個英數字，例如 #1B1F1E" : undefined} />;
}
function Photo({ id, v, set }: Part & { id: string }) {
  const [busy, send] = useSend("brand", id, (bg) => set({ bg }));
  return (
    <FormBlock title="封面照片（可以不放）" hint="放了以後，找課頁的品牌卡和品牌頁最上面改用這張照片，標誌縮小放旁邊。">
      {v.bg ? <Img {...fromPic({ src: picOf(v.bg) })} w={420} ratio={16 / 9} radius={16} /> : null}
      <Button fullWidth variant="secondary" icon="image-outline" loading={busy} label={v.bg ? "換一張照片" : "上傳照片"} onPress={() => void send()} />
      {v.bg ? <Button fullWidth variant="ghost" label="不要照片，用標誌" onPress={() => set({ bg: null })} /> : null}
    </FormBlock>
  );
}
function Words({ v, set }: Part) {
  const cats = useOptions()?.cats ?? [];
  return <Many title="其他說法" hint="搜尋這些字，也找得到這個品牌" free picked={v.cats.map((x) => ({ key: x, label: x }))} options={cats.map((x) => ({ key: x, label: x }))} onChange={(l) => set({ cats: l.map((x) => x.key) })} />;
}
function Remove({ x }: { x: BrandEdit }) {
  const close = useSheetDismiss();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("DELETE", `${BRANDS}/${x.id}`);
      void fresh();
      close(() => undoBar(undo, fresh));
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  return (
    <>
      <Button fullWidth variant="danger" icon="trash-outline" loading={busy} label="刪除這個品牌" onPress={() => void run()} />
      <Text variant="caption" tone="muted">
        課程和教材都會留著，只是拿掉這個品牌；品牌卡放進回收桶。
      </Text>
    </>
  );
}
