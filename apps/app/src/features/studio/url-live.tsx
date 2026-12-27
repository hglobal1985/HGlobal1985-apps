/** 網址分兩段：前段是系列的英文名稱、後段是這張卡的。哪一段打一個字，下面的完整網址就跟著變（杜杜龍 2026-12-27）。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Field, fullUrl, Icon, Press, shareIcon, shareLink, Text } from "@kit/ui";
import { newSeries, readNewSeries } from "@shared/new-series.ts";
import { lookAt, typing, type UrlInfo } from "@shared/url-look.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Group, useOptions } from "./parts.tsx";
import { UNSORTED } from "@shared/where.ts";

/** 這張卡現在選的系列、中心底下，哪些網址用過了；換了才再問一次，拿到新的以前先留著舊的。 */
export function useUrls(): UrlInfo | undefined {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  const now = withQuery("/studio/urls", { id: desk.fresh ? undefined : desk.id, series: x.series, unit: x.hosts[0]?.unit, starts: x.starts, title: x.title });
  const [path, setPath] = useState(now);
  useEffect(() => {
    const t = setTimeout(() => setPath(now), 350);
    return () => clearTimeout(t);
  }, [now]);
  const { data } = useApi<UrlInfo>(path, { fresh: 60 });
  const [kept, setKept] = useState(data);
  if (data && data !== kept) setKept(data);
  const info = data ?? kept;
  return info && typing(info, x.series);
}
const wrap = { overflowWrap: "anywhere" } as object;

export function UrlFields({ owner, why, error }: { owner: boolean; why?: string; error?: string }) {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  return (
    <Group title="網址" hint={why ?? (owner ? "前段加後段，接起來就是別人點的網址" : undefined)}>
      {owner ? (
        <>
          <Front />
          <Field label="後段：這張卡的名稱（可以不填）" value={x.url} onChange={(v) => desk.field("url", v.trim().toLowerCase())} max={60} paste={false} error={error} placeholder="例如：platinum，空白＝自動給號碼" hint="改了以後，舊網址照樣打得開" />
        </>
      ) : null}
      <UrlLive />
    </Group>
  );
}
/** 前段：剛新增的系列可以取；已經有的系列整個系列共用，只給看。 */
function Front() {
  const desk = useDesk();
  const { sp } = useTheme();
  const series = useDoc((d) => d.course.series);
  const info = useUrls();
  const all = useOptions()?.series ?? [];
  const born = readNewSeries(series);
  if (born) return <Field label={`前段：系列「${born.name}」的英文名稱`} value={born.slug} onChange={(v) => desk.field("series", newSeries(born.name, v))} max={30} paste={false} error={born.slug ? info?.slugWhy || undefined : undefined} placeholder="例如：download" hint="這個系列以後每張卡都用同一個前段" />;
  const s = all.find((v) => v.id === series);
  const name = s && s.name !== UNSORTED ? s.title || s.name : "";
  const say = info?.series ? `${info.series.slug}（${name ? `系列「${name}」全部的卡共用` : "還沒選系列的卡共用"}）` : name ? `系列「${name}」還沒取英文名稱` : "還沒選系列";
  return (
    <View style={{ gap: sp(3) }}>
      <Text variant="callout" bold>
        前段：系列的英文名稱
      </Text>
      <Text style={wrap}>{say}</Text>
    </View>
  );
}
function UrlLive() {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const own = useDoc((d) => d.course.url);
  const was = desk.course.use((x) => x.path);
  const info = useUrls();
  if (!info) return null;
  const look = lookAt(own, info);
  // 已經是現在的網址：按一下就複製。還沒發布的複製了也打不開，只給看。
  const live = !desk.fresh && look.main === was;
  const bad = look.tone === "bad";
  const off = bad || look.tone === "off";
  const body = (
    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
      <Text variant="caption" bold tone={bad ? "danger" : "accent"}>
        {bad ? "這樣取不能用" : live ? "現在的完整網址（按一下分享或複製）" : "發布後的完整網址"}
      </Text>
      <Text bold selectable={!live} style={wrap}>
        {decodeURI(fullUrl(look.main))}
      </Text>
      {look.also ? <Text variant="callout" style={wrap}>{`${decodeURI(fullUrl(look.also))}（也打得開）`}</Text> : null}
      <Text variant="caption" tone={off ? "danger" : "muted"}>
        {look.say}
      </Text>
    </View>
  );
  const box = { flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(56), borderRadius: 14, backgroundColor: bad ? c.dangerSoft : c.accentSoft, padding: sp(12) } as const;
  return live ? (
    <Press squeeze="row" label={`分享網址 ${decodeURI(fullUrl(was))}`} onPress={() => void shareLink({ title: desk.doc.course.title, url: was })} style={box}>
      {body}
      <Icon name={shareIcon()} size={20} color={c.accentText} />
    </Press>
  ) : (
    <View aria-live="polite" style={box}>
      {body}
    </View>
  );
}
/** 「基本」裡的那一行：只看，不在這裡改。 */
export function UrlLine() {
  const own = useDoc((d) => d.course.url);
  const info = useUrls();
  if (!info) return null;
  const look = lookAt(own, info);
  return (
    <Text variant="callout" style={wrap}>
      <Text variant="callout" bold>
        網址：
      </Text>
      {decodeURI(fullUrl(look.main))}
    </Text>
  );
}
