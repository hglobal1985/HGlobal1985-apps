/** 重複的影片：左右兩邊擺在一起，決定留哪一邊，或兩邊都留。沒決定之前兩邊都照樣看得到。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, ErrorView, flashText, Fold, Press, SkeletonRows, Text, undoBar } from "@kit/ui";
import type { DupPair, DupSide, DupView } from "@shared/imports.ts";
import { blankLesson } from "@shared/studio.ts";
import { agoText, clock, dayText } from "@shared/time.ts";
import { go } from "@kit/layers";
import { Thumb } from "../../studio/thumb.tsx";
import { AdminScreen } from "../screen.tsx";

const PATH = "/imports/dups";
const WHY: Record<DupPair["why"], string> = { same: "同一支影片，放在兩張卡", stills: "同一個檔案，傳了兩次", title: "片長和標題都一樣" };
export default function Dups() {
  const { data, fail, loading, reload } = useApi<DupView>(PATH, { fresh: 0 });
  const [busy, setBusy] = useState(false);
  const scan = async () => {
    setBusy(true);
    try {
      const r = await api<{ fresh: number; left: number }>("POST", `${PATH}/scan`);
      flashText(r.fresh ? `又找到 ${r.fresh} 對` : r.left ? `還有 ${r.left} 支影片沒比完，每天會自動接著比` : "沒有新的", r.fresh ? "good" : "plain");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
    void refresh(PATH);
  };
  return (
    <AdminScreen code="dups" count={data?.open.length || undefined} onRefresh={reload}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <Button fullWidth variant="secondary" icon="ph-arrows-clockwise-bold" label="現在找一次" sub="每天凌晨也會自動找" loading={busy} onPress={() => void scan()} />
          {data.open.length ? (
            <CardGrid min={340} max={2}>
              {data.open.map((p) => (
                <Pair key={p.id} p={p} />
              ))}
            </CardGrid>
          ) : (
            <EmptyState icon="ph-check-circle-fill" title="沒有重複的影片" body="之後匯入到一樣的影片，會照樣上架，再列在這裡讓你決定。" />
          )}
          {data.done.length ? <Done list={data.done} /> : null}
        </>
      )}
    </AdminScreen>
  );
}
async function decide(id: string, keep: string): Promise<void> {
  try {
    const r = await api<{ undo: { id: string; label: string } | null }>("POST", `${PATH}/${encodeURIComponent(id)}`, { keep });
    if (r.undo) undoBar(r.undo, () => void refresh(PATH, "/today", "/courses"));
    else flashText("好了");
  } catch (e) {
    flashText(errorText(e), "bad");
  }
  void refresh(PATH, "/today", "/courses");
}
function Pair({ p }: { p: DupPair }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState("");
  const pick = async (keep: string) => {
    setBusy(keep);
    await decide(p.id, keep);
    setBusy("");
  };
  return (
    <Card gap={12}>
      <Text variant="callout" bold tone="warning">
        {WHY[p.why]}
      </Text>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        {(["a", "b"] as const).map((k) => (
          <View key={k} style={{ flex: 1, minWidth: 0, gap: sp(8) }}>
            <Side s={p[k]} />
            <Button fullWidth size="small" label={k === "a" ? "留左邊" : "留右邊"} loading={busy === k} disabled={!!busy} onPress={() => void pick(k)} />
          </View>
        ))}
      </View>
      <Button fullWidth size="small" variant="secondary" label="兩邊都留" loading={busy === "both"} disabled={!!busy} onPress={() => void pick("both")} />
      <Text variant="caption" tone="muted">
        不留的那一邊會收起來，它的讚、留言、觀看進度和分享出去的網址都併到留下來的這一邊；五秒內可以復原。
      </Text>
    </Card>
  );
}
function Side({ s }: { s: DupSide }) {
  const { sp } = useTheme();
  const nums = [s.likes ? `${s.likes} 個讚` : "", s.comments ? `${s.comments} 則留言` : "", s.files ? `${s.files} 個附件` : ""].filter(Boolean).join("・");
  return (
    <Press squeeze="row" label={`打開《${s.course.title}》`} onPress={() => go(s.course.path)} style={{ gap: sp(6), flex: 1 }}>
      <Thumb lesson={blankLesson(s.id, { media: s.media.id })} media={s.media} w={150} />
      <Text variant="callout" bold lines={3}>
        {s.title}
      </Text>
      <Text variant="caption" tone="accent" lines={2}>
        《{s.course.title}》
      </Text>
      <Text variant="caption" tone="muted" lines={3}>
        {[s.media.type === "gj" ? "乾淨世界" : "YouTube", s.media.seconds ? clock(s.media.seconds) : "", s.on ? dayText(s.on) : "", s.people.join("、")].filter(Boolean).join("・")}
      </Text>
      {nums ? (
        <Text variant="caption" bold>
          {nums}
        </Text>
      ) : null}
    </Press>
  );
}
function Done({ list }: { list: DupView["done"] }) {
  const { sp } = useTheme();
  return (
    <Fold title="決定過的" count={list.length}>
      <View style={{ gap: sp(4) }}>
        {list.map((x) => (
          <View key={x.id} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 52 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="callout" lines={2}>
                {x.note}
              </Text>
              <Text variant="caption" tone="muted">
                {agoText(x.at)}
              </Text>
            </View>
            {x.both ? <Button size="small" variant="ghost" label="重新決定" onPress={() => void decide(x.id, "undo")} /> : null}
          </View>
        ))}
      </View>
    </Fold>
  );
}
