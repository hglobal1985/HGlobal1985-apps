import { useEffect, useMemo, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api, FM_NAME, TAG_SLUG_RE, type FileBrand, type FileTagLinks } from "@/api/client";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Card, EmptyState, ErrorView, LoadingView, NoticeBox, Screen, Section, SettingsFooter } from "@/ui";

type Draft = Record<string, { slug: string; emoji: string }>;
const host = () => (typeof location !== "undefined" ? location.host : "learn.hglobal1985.com");
const draftOf = (d: FileTagLinks | undefined): Draft => Object.fromEntries([...(d?.brands ?? []), ...(d?.cats ?? [])].map((b) => [b.id, { slug: b.slug ?? "", emoji: b.emoji ?? "" }]));

/**
 * 設定 > 檔案標籤圖示與網址（杜杜龍 2026-12-21，只有超級管理員；和「分享預設值」的類型圖示分開）。
 * 每個品牌、分類標籤：代表圖示（emoji）、永久網址 /tag/編號（自動依序編號、永遠不變）、自訂短網址 /tag/短網址（例 /tag/opp）。
 * 還沒有任何檔案的分類也列在這裡，可以先設定好。邀請面板的 QR Code 預設用短網址，勾「改用永久網址」才換成 /tag/編號。
 */
export default function FileTagLinksScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const r = useApi<FileTagLinks>("/admin/file-tags");
  const base = useMemo(() => draftOf(r.data), [r.data]);
  const [d, setD] = useState<Draft>(base);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  useEffect(() => setD(base), [base]);

  const changed = Object.keys(d).filter((id) => d[id]!.slug.trim().toLowerCase() !== base[id]?.slug || d[id]!.emoji.trim() !== base[id]?.emoji);
  const dirty = changed.length > 0;
  const save = async (): Promise<boolean> => {
    setBusy(true);
    setMsg(null);
    const bad: Record<string, string> = {};
    for (const id of changed) {
      try {
        await api("PUT", `/admin/file-tags/${id}`, { slug: d[id]!.slug.trim().toLowerCase(), emoji: d[id]!.emoji.trim() });
      } catch (e) {
        bad[id] = (e as Error).message;
      }
    }
    setErrs(bad);
    setBusy(false);
    r.reload();
    const n = Object.keys(bad).length;
    setMsg(n ? { tone: "danger", text: `有 ${n} 個沒存成功，請看標紅字的那幾個。其他的已儲存。` } : { tone: "success", text: "已儲存。" });
    return n === 0;
  };
  useUnsavedPrompt({ dirty, save, discard: () => (setD(base), setErrs({})) });
  if (!canUseSuperPage(member, "admin/file-tag-links")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  if (!r.data) return <Screen header={false}>{r.error ? <ErrorView message={r.error} onRetry={r.reload} /> : <LoadingView />}</Screen>;

  const set = (id: string, k: "slug" | "emoji", v: string) => setD((x) => ({ ...x, [id]: { ...x[id]!, [k]: k === "slug" ? v.replace(/\s/g, "").toLowerCase().slice(0, 30) : v.slice(0, 8) } }));
  const row = (b: FileBrand) => {
    const v = d[b.id] ?? { slug: "", emoji: "" };
    const slug = v.slug.trim();
    const slugBad = slug && !TAG_SLUG_RE.test(slug);
    return (
      <View key={b.id} style={[styles.line, { borderColor: errs[b.id] ? c.danger : c.border }]}>
        <View style={styles.row}>
          <TextInput {...NO_AUTOFILL} value={v.emoji} onChangeText={(t) => set(b.id, "emoji", t)} placeholder="🙂" placeholderTextColor={c.textMuted} accessibilityLabel={`${b.name} 的圖示`} style={[styles.input, type.title, { width: 64, textAlign: "center", color: c.text, borderColor: c.border, backgroundColor: c.surface }]} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText numberOfLines={1} style={{ fontWeight: "700" }}>{b.name}</AppText>
            <AppText variant="caption" tone="muted">{b.count ? `${b.count} 個檔案` : "還沒有檔案"}</AppText>
          </View>
        </View>
        <View style={[styles.row, { gap: 4 }]}>
          <AppText variant="callout" tone="muted">/tag/</AppText>
          <TextInput {...NO_AUTOFILL} autoCapitalize="none" autoCorrect={false} value={v.slug} onChangeText={(t) => set(b.id, "slug", t)} placeholder="自訂短網址（例：opp）" placeholderTextColor={c.textMuted} accessibilityLabel={`${b.name} 的短網址`} style={[styles.input, type.body, { flex: 1, minWidth: 0, color: c.text, borderColor: slugBad ? c.danger : c.border, backgroundColor: c.surface }]} />
        </View>
        {slugBad ? <AppText variant="caption" tone="danger">英文小寫開頭，2～30 個英文小寫、數字或減號</AppText> : null}
        {errs[b.id] ? <AppText variant="caption" tone="danger">{errs[b.id]}</AppText> : null}
        <AppText variant="caption" tone="muted" selectable>
          {`永久網址：${host()}/tag/${b.no ?? "（存檔後產生）"}${slug && !slugBad ? `\n短網址：${host()}/tag/${slug}` : ""}`}
        </AppText>
      </View>
    );
  };
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={busy} onSave={() => void save()} onDiscard={() => (setD(base), setErrs({}))} />}>
      <AppText variant="callout" tone="muted">
        {`「${FM_NAME}」每個品牌、分類標籤的代表圖示與網址。改完按最下面的「儲存」。`}
      </AppText>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <Card>
        <AppText variant="caption" tone="muted">
          {"・圖示只能放 emoji，沒有 Logo 的標籤會在圓圈裡顯示它，標籤頁的標題前面也會加上它。\n・永久網址＝/tag/編號：系統依序自動編號，永遠不變（標籤刪掉了編號也不會給別人用），適合印在海報。\n・短網址＝/tag/自訂名稱：邀請面板的 QR Code 預設用它；改短網址後舊的短網址就失效，所以印出去的東西請用永久網址。\n・沒設短網址的標籤，邀請一律用永久網址。"}
        </AppText>
      </Card>
      <Section fold title={`品牌（${r.data.brands.length}）`}>
        <View style={{ gap: space.sm }}>{r.data.brands.map(row)}</View>
      </Section>
      <Section fold title={`分類（${r.data.cats.length}）`}>
        <View style={{ gap: space.sm }}>{r.data.cats.map(row)}</View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  line: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 4 },
});
