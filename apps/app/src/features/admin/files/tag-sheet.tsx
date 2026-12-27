/** 改一個標籤的樣子：短網址、圖示；分類還可以換圖和底色（品牌的圖跟著品牌走）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, copyText, EditSheet, Field, flashText, fullUrl, Loading, pickImages, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import { type DepotTagEdit, TAG_COLORS, TAG_SLUG, tagPath } from "@shared/depot.ts";
import { canPage, pageOf } from "@shared/pages/index.ts";
import { sendImage } from "../../studio/art.tsx";
import { ColorDots } from "../parts/color-dots.tsx";
import { DEPOT_API, emojiOf, EMOJIS, KIND_WORD, slugOf, times, TOUCHED } from "./part.ts";
import { TagPic } from "./pics.tsx";

/** 圖：原本的只有網址；剛傳的才有鑰匙（存的時候送鑰匙）。 */
type Art = { url: string; key?: string } | null;
type Look = { slug: string; emoji: string; bg: string; logo: Art; cover: Art };

export default function TagSheet({ t, onClose }: { t: DepotTagEdit; onClose: () => void }) {
  const { c, sp } = useTheme();
  const [was] = useState<Look>(() => ({ slug: t.slug ?? "", emoji: t.emoji, bg: t.bg, logo: t.logo ? { url: t.logo } : null, cover: t.cover ? { url: t.cover } : null }));
  const [v, setV] = useState(was);
  const set = (x: Partial<Look>) => setV((o) => ({ ...o, ...x }));
  const changed = (Object.keys(was) as (keyof Look)[]).filter((k) => JSON.stringify(v[k]) !== JSON.stringify(was[k]));
  const bad = v.slug && !TAG_SLUG.test(v.slug) ? "第一個字要是英文，至少兩個字" : null;
  const link = tagPath({ no: t.no, slug: v.slug });
  const pic = v.logo ?? v.cover;
  const save = async () => {
    const body = Object.fromEntries(changed.map((k) => { const x = v[k]; return [k, x && typeof x === "object" ? x.key : x]; }));
    const { undo } = await api<{ undo: UndoInfo | null }>("PUT", `${DEPOT_API}/tags/${t.no}`, body);
    if (undo) undoBar(undo, () => refresh(...TOUCHED));
    void refresh(...TOUCHED);
  };
  return (
    <EditSheet title={`${KIND_WORD[t.kind]}「${t.name}」`} tall dirty={changed.length > 0} why={bad ?? undefined} onSave={save} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(12), borderRadius: 16, backgroundColor: c.surfaceMuted }}>
        <TagPic t={{ name: t.name, emoji: v.emoji, bg: v.bg, pic: pic ? { src: pic.url } : null }} w={60} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline">{[t.name, v.emoji].filter(Boolean).join(" ")}</Text>
          <Text variant="callout" tone="muted">
            {fullUrl(link).replace(/^https?:\/\//, "")}
          </Text>
          <Text variant="caption" tone="muted">
            {t.n ? `${times(t.n)} 個檔案` : "還沒有檔案用到"}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" icon="ph-eye-bold" label="看這一頁" href={t.path} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" icon="ph-copy-bold" label="複製網址" onPress={() => void copyText(fullUrl(t.path))} />
        </View>
      </View>
      <Field label="短網址" kind="url" paste={false} value={v.slug} max={30} onChange={(x) => set({ slug: slugOf(x) })} placeholder="例如 opp" error={bad} hint={`好唸好記，印在紙上也好打。以前印過的 /tag/${t.no} 一樣打得開。`} />
      <Emoji value={v.emoji} onChange={(emoji) => set({ emoji })} />
      {t.kind === "cat" ? (
        <>
          <Picture no={t.no} place="logo" title="圖" sub="去背的標誌最好看；沒有放就用圖示。" art={v.logo} bg={v.bg} onChange={(logo) => set({ logo })} />
          <Picture no={t.no} place="brand" title="照片" sub="沒有標誌時用這一張。" art={v.cover} bg="" onChange={(cover) => set({ cover })} />
          <ColorDots label="圖後面的底色" none="自動" list={TAG_COLORS} value={v.bg} onChange={(bg) => set({ bg })} />
        </>
      ) : (
        <Brand />
      )}
    </EditSheet>
  );
}
function Brand() {
  const { sp } = useTheme();
  const viewer = useViewer();
  const page = canPage(viewer, "brands") ? pageOf("brands") : undefined;
  return (
    <View style={{ gap: sp(8) }}>
      <Text variant="callout" tone="muted">
        名字、圖和底色跟著品牌走，品牌改了這裡就一起變。
      </Text>
      {page ? <Button size="small" variant="secondary" icon="create-outline" label="去改這個品牌" href={page.path} /> : null}
    </View>
  );
}
function Emoji({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { c, sp, sz } = useTheme();
  return (
    <View style={{ gap: sp(8) }}>
      <Field label="圖示" value={value} onChange={(x) => onChange(emojiOf(x))} placeholder="點下面的，或自己打一個表情符號" clearable />
      <View role="radiogroup" aria-label="常用的圖示" style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
        {EMOJIS.map((x) => (
          <Press key={x} role="radio" aria-checked={x === value} label={x} onPress={() => onChange(x === value ? "" : x)} style={{ width: sz(44), height: sz(44), borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: x === value ? 2 : 0, borderColor: c.accent, backgroundColor: x === value ? c.accentSoft : c.surfaceMuted }}>
            <Text fixed style={{ fontSize: sz(22), lineHeight: sz(30) }}>
              {x}
            </Text>
          </Press>
        ))}
      </View>
    </View>
  );
}
function Picture({ no, place, title, sub, art, bg, onChange }: { no: number; place: "logo" | "brand"; title: string; sub: string; art: Art; bg: string; onChange: (a: Art) => void }) {
  const { c, sz, sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const pick = async () => {
    const [p] = await pickImages({ max: place === "logo" ? 1000 : 1800 });
    if (!p) return;
    setBusy(true);
    try {
      const got = await sendImage(place, `tag-${no}`, p.file);
      onChange({ key: got.key, url: got.url });
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      p.forget();
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: sp(8) }}>
      <Text variant="callout" bold>
        {title}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        {busy ? (
          <View style={{ width: sz(64), height: sz(64), alignItems: "center", justifyContent: "center" }}>
            <Loading />
          </View>
        ) : art ? (
          <TagPic t={{ name: "", emoji: "", bg, pic: { src: art.url } }} w={64} />
        ) : (
          <View style={{ width: sz(64), height: sz(64), borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.border }} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: sp(6) }}>
          <Text variant="caption" tone="muted">
            {sub}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
            <Button size="small" variant="secondary" icon="ph-upload-simple-bold" label={art ? "換一張" : "選一張"} disabled={busy} onPress={() => void pick()} />
            {art ? <Button size="small" variant="danger" label="拿掉" disabled={busy} onPress={() => onChange(null)} /> : null}
          </View>
        </View>
      </View>
    </View>
  );
}
