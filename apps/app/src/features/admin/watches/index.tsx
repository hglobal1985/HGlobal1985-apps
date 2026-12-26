/**
 * 主動提醒：系統每小時自己看一遍，有新的狀況才傳一則站內通知，同一件事只講一次。
 * 每一種右邊的開關＝要不要通知我；關掉的照樣檢查，數字在這裡和「今天」看得到。
 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, put, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, CountPill, ErrorView, flashText, FormBlock, Press, SkeletonRows, Switch, Text } from "@kit/ui";
import type { WatchItem } from "@shared/talk.ts";
import { agoText } from "@shared/time.ts";
import { Lamp } from "../parts/lamp.tsx";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";

const AT = "/admin/watches";
type Got = { items: WatchItem[] };
const GROUPS = [
  { key: "error", title: "有東西沒做成", hint: "失敗、壞掉、連不上" },
  { key: "quota", title: "快用完了", hint: "額度、花費" },
  { key: "decide", title: "等你決定", hint: "重複的、可以合併的、要你看一眼的" },
] as const;

export default function WatchesPage() {
  const { data, fail, loading, reload } = useApi<Got>(AT, { fresh: 0 });
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const list = data?.items ?? [];
  const last = list.reduce((a, x) => (x.checkedAt && x.checkedAt > a ? x.checkedAt : a), "");
  const hot = list.filter((x) => x.n).length;
  const check = async () => {
    setBusy(true);
    try {
      const r = await api<Got & { told: number }>("POST", AT);
      put<Got>(AT, { items: r.items });
      flashText(r.told ? `有 ${r.told} 件新的，已經傳通知給你` : "檢查好了，沒有新的狀況");
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  const flip = (x: WatchItem, on: boolean) =>
    void mutate<Got>(AT, (old) => ({ items: old.items.map((y) => (y.kind === x.kind ? { ...y, off: !on } : y)) }), () => api("PUT", AT, { kind: x.kind, off: !on })).catch((e) => flashText(errorText(e), "bad"));
  const block = (key: WatchItem["group"]) => {
    const g = GROUPS.find((x) => x.key === key)!;
    const mine = list.filter((x) => x.group === key).sort((a, b) => Number(b.n > 0) - Number(a.n > 0));
    return mine.length ? (
      <FormBlock title={g.title} hint={g.hint}>
        <View>
          {mine.map((x, i) => (
            <Row key={x.kind} x={x} line={i < mine.length - 1} onFlip={(on) => flip(x, on)} />
          ))}
        </View>
      </FormBlock>
    ) : null;
  };
  return (
    <AdminScreen code="watches" onRefresh={reload}>
      {data ? (
        <>
          <Card>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(12) }}>
              <View style={{ flexGrow: 1, flexBasis: 220, minWidth: 0, gap: 2 }}>
                <Text variant="headline">{hot ? `現在有 ${hot} 件要看` : "現在都正常"}</Text>
                <Text variant="callout" tone="muted">
                  {`${last ? `${agoText(last)}檢查過。` : ""}每小時自己看一遍；有新的狀況才通知你，同一件事只講一次。`}
                </Text>
              </View>
              <Button variant="secondary" icon="refresh" label="馬上檢查" loading={busy} onPress={() => void check()} />
            </View>
          </Card>
          <Cols
            left={
              <>
                {block("error")}
                {block("quota")}
              </>
            }
            right={block("decide")}
          />
        </>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
    </AdminScreen>
  );
}
function Row({ x, line, onFlip }: { x: WatchItem; line: boolean; onFlip: (on: boolean) => void }) {
  const { c, sp, sz } = useTheme();
  const hot = x.n > 0;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <Press squeeze="row" role="link" label={`${x.label}${hot ? `，${x.n} 筆` : ""}`} onPress={() => go(x.link)} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(60), paddingVertical: sp(8) }}>
        <Lamp state={!x.checkedAt ? "unknown" : !hot ? "ok" : x.group === "decide" ? "warn" : "bad"} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6) }}>
            <Text bold style={{ flexShrink: 1 }}>
              {x.label}
            </Text>
            {hot ? <CountPill small count={x.n} tone={x.group === "decide" ? "accent" : "danger"} /> : null}
          </View>
          <Text variant="caption" tone="muted" lines={hot ? 3 : 2}>
            {hot && x.note ? x.note : x.desc}
          </Text>
        </View>
      </Press>
      <Switch label={`「${x.label}」要通知我`} value={!x.off} onChange={onFlip} />
    </View>
  );
}
