import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { api, type MediaTrText } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, NoticeBox, SegmentTabs } from "@/ui";

const two = (n: number) => String(n).padStart(2, "0");
const clockSec = (s: number) => `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(Math.floor(s % 60))}`;
/** 逐字稿面板目前看哪一種：校稿版、原始聽稿、只看改了哪些句子。 */
export type ReviewTab = "fixed" | "raw" | "diff";

/**
 * 課程逐字稿的「Claude 二次校稿」（杜杜龍 2026-12-22）：放在後台看逐字稿的面板最上面。
 * 一次校約 8 分鐘的內容，由這裡一批一批叫到做完；關掉面板就停，下次按「繼續校稿」從沒做的接著做。
 * 「校稿版／原始聽稿」是切換**大家看到的那一版**（字幕也跟著換），不是只換這個畫面。
 */
export function ReviewPanel({ text, tab, onTab, onReload }: { text: MediaTrText; tab: ReviewTab; onTab: (t: ReviewTab) => void; onReload: () => Promise<void> }) {
  const r = text.review;
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  if (!r || text.status !== "done" || !r.total) return null;
  const done = left === null ? r.done : Math.max(r.done, r.total - left);
  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      let n = 1;
      while (n > 0 && alive.current) {
        n = (await api<{ left: number }>("POST", "/admin/media-tr/review", { src: text.src })).left;
        if (alive.current) setLeft(n);
      }
    } catch (e) {
      if (alive.current) setErr((e as Error).message);
    }
    if (!alive.current) return;
    await onReload().catch(() => undefined);
    setLeft(null);
    setBusy(false);
  };
  const pick = async (t: ReviewTab) => {
    onTab(t);
    if (t === "diff" || (t === "raw") === r.raw) return;
    setErr("");
    try {
      await api("POST", "/admin/media-tr/review-view", { src: text.src, raw: t === "raw" });
      await onReload();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      {r.done ? <SegmentTabs value={tab} onChange={(t) => void (busy ? undefined : pick(t as ReviewTab))} options={[{ key: "fixed", label: "校稿版" }, { key: "raw", label: "原始聽稿" }, { key: "diff", label: `改了 ${r.changes.length} 句` }]} /> : null}
      {done < r.total ? <Button label={busy ? `Claude 校稿中 ${done}／${r.total} 分鐘` : r.done ? "繼續校稿" : "請 Claude 校稿"} icon="sparkles-outline" loading={busy} disabled={busy} onPress={() => void run()} fullWidth /> : null}
      <AppText variant="caption" tone="muted">
        {busy
          ? "請先不要關掉這個面板；關掉會停在這裡，下次可以接著做。"
          : r.done
            ? `已校 ${r.done}／${r.total} 分鐘，花了約 ${r.usd.toFixed(2)} 美元。選「校稿版」或「原始聽稿」，會員看到的逐字稿和字幕會跟著換，兩版都會保留。`
            : "只改聽錯的字，時間不會動，原始聽稿會保留。"}
      </AppText>
      {err ? <NoticeBox tone="danger" text={err} /> : null}
    </View>
  );
}

/** 改了哪些句子：上面原本、下面改後；整句刪掉的寫明原因。 */
export function ReviewDiff({ text }: { text: MediaTrText }) {
  const { c } = useTheme();
  const list = text.review?.changes ?? [];
  if (!list.length) return <AppText tone="muted">沒有需要改的句子（簡體轉繁體不列在這裡）。</AppText>;
  return (
    <>
      {list.map((x, i) => (
        <View key={i} style={{ flexDirection: "row", gap: space.sm, borderBottomWidth: 1, borderBottomColor: c.border, paddingBottom: space.sm }}>
          <AppText variant="caption" tone="muted" style={{ width: 64 }}>{clockSec(x.s)}</AppText>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText style={{ color: c.danger, textDecorationLine: "line-through" }}>{x.before}</AppText>
            <AppText style={{ color: x.after ? c.success : c.textMuted }}>{x.after || "（整句刪掉：判斷是語音辨識自己編的）"}</AppText>
          </View>
        </View>
      ))}
    </>
  );
}
