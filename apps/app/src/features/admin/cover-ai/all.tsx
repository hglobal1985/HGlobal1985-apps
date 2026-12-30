/** 總覽：每一支影片 AI 挑的幾張排在一起，點哪一張就用哪一張；沒指定的自動用分數最高的。手動指定過的不會再自動換，要的話可以改回自動。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh, useMore, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, Chips, EmptyState, ErrorView, Field, flashFail, flashText, fromPic, Img, Menu, Pill, Press, SkeletonRows, Text } from "@kit/ui";
import { COVER_SHOWS, type CoverList, type CoverPick, type CoverShow } from "@shared/cover-ai.ts";
import { clock } from "@shared/time.ts";
import { useLater } from "../../account/inputs/person.tsx";
import { Tile } from "../../studio/cover-tile.tsx";
import { BASE, LIST } from "./part.ts";

const NONE: Record<CoverShow, string> = {
  all: "還沒有影片", ai: "還沒有 AI 自動選的", mine: "還沒有手動指定的", none: "每一支都挑過了", fail: "每一支都抓得到畫面", files: "雲端檔案還沒有挑過的影片",
};
export function All({ on }: { on: boolean }) {
  const { sp } = useTheme();
  const [show, setShow] = useState<CoverShow>("all");
  const [q, setQ] = useState("");
  const word = useLater(q.trim());
  const { items, first, more, loadingMore, fail, reload } = useMore<CoverPick, CoverList & { items: CoverPick[] }>(withQuery(LIST, { show, q: word || undefined }), { fresh: 0 });
  if (fail && !first) return <ErrorView fail={fail} onRetry={reload} />;
  return (
    <View style={{ gap: sp(12) }}>
      <Text variant="callout" tone="muted">
        點哪一張就用哪一張，馬上生效。還沒指定的，網站會自動用 AI 分數最高的那一張。
      </Text>
      <Field kind="search" value={q} onChange={setQ} placeholder="找課程或影片名稱" />
      <Chips label="看哪一種" value={show} onChange={(k) => setShow(k as CoverShow)} options={COVER_SHOWS.map((x) => ({ key: x.key, label: x.label, count: first?.n[x.key] }))} scroll />
      {!first ? (
        <SkeletonRows />
      ) : items.length ? (
        <CardGrid min={330} max={4}>
          {items.map((x) => (
            <One key={`${x.target}${x.at}${x.chosen}${x.manual}`} x={x} on={on} />
          ))}
        </CardGrid>
      ) : (
        <EmptyState icon="ph-sparkle" title={word ? "找不到這支影片" : NONE[show]} />
      )}
      {more || loadingMore ? <Button variant="secondary" label="再看更多" loading={loadingMore} onPress={() => more?.()} /> : null}
    </View>
  );
}

function One({ x, on }: { x: CoverPick; on: boolean }) {
  const { sp } = useTheme();
  // 按下去馬上換，伺服器說不行再換回來。
  const [now, setNow] = useState({ at: x.chosen, manual: x.manual });
  const send = async (path: string, body: object, say: string) => {
    try {
      await api("POST", `${BASE}/${path}`, body);
      flashText(say, "good");
      void refresh("/courses", "/find", "/series", "/home");
      return true;
    } catch (e) {
      flashFail(e);
      return false;
    }
  };
  const put = async (next: typeof now, path: string, body: object, say: string) => {
    const old = now;
    setNow(next);
    if (!(await send(path, body, say))) setNow(old);
  };
  const again = async () => {
    if (await send("again", { target: x.target }, "排到最前面了，約 1～2 分鐘")) void refresh(BASE);
  };
  const best = x.items[now.at];
  const busy = x.state === "wait";
  return (
    <Card gap={8}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Press squeeze="row" disabled={!x.path} label={x.title} role="link" onPress={() => x.path && go(x.path)} style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={2}>
            {x.title}
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {x.sub}
          </Text>
        </Press>
        {busy ? <Pill label="排隊中" /> : x.own || now.manual ? <Pill label="手動指定" tone="accent" /> : x.state === "fail" ? <Pill label="抓不到畫面" tone="warning" /> : x.state === "done" ? <Pill label="AI 自動選" /> : null}
        <Menu
          label={`「${x.title}」的更多動作`}
          items={[
            !x.own && now.manual && { label: "改回 AI 自動選", icon: "ph-sparkle", onPress: () => void put({ at: 0, manual: false }, "auto", { target: x.target }, "改回自動了，用 AI 分數最高的那一張") },
            { label: x.items.length ? "請 AI 重挑這一支" : "請 AI 挑這一支", icon: "ph-arrow-counter-clockwise-bold", why: on ? undefined : "AI 挑封面關著，先到「進度」打開", onPress: () => void again() },
            x.edit ? { label: "到編輯課程換別的圖", icon: "ph-pencil-simple-bold", onPress: () => go(x.edit!) } : null,
          ]}
        />
      </View>
      {x.own ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Img {...fromPic(x.own.pic ? { src: x.own.pic } : null)} w={130} ratio={16 / 9} radius={10} style={{ width: 118 }} />
          <Text variant="caption" tone="muted" style={{ flex: 1 }}>
            網站上用的是你在編輯課程時選的這一張。
          </Text>
        </View>
      ) : null}
      {x.items.length ? (
        <View role="radiogroup" aria-label={`「${x.title}」的封面`} style={{ flexDirection: "row", flexWrap: "wrap", margin: -4 }}>
          {x.items.map((p, i) => (
            <Tile key={p.pic} on={!x.own && i === now.at} label={`${i ? clock(Math.floor(p.sec)) : "AI 首選"}・${p.score} 分`} src={p.pic} off={!!x.own} onPress={() => void put({ at: i, manual: true }, "use", { target: x.target, at: i }, "封面換好了")} />
          ))}
        </View>
      ) : null}
      {(best?.why && !x.own) || x.note || !x.items.length ? (
        <Text variant="caption" tone="muted">
          {[best?.why && !x.own ? `AI 說：${best.why}` : "", x.state === "fail" ? x.note : "", x.items.length || x.state === "fail" ? "" : busy ? "AI 正在排隊挑，好了會自動換上去。" : "還沒挑過，現在用的是開始後 20 秒的畫面。"].filter(Boolean).join("・")}
        </Text>
      ) : null}
    </Card>
  );
}
