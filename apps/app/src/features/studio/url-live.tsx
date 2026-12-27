/** 網址分兩段：前段是系列的英文名稱、後段是這張卡的。哪一段打一個字，下面的完整網址就跟著變（杜杜龍 2026-12-27）。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Field, Text, UrlBox, type UrlBoxProps } from "@kit/ui";
import { newSeries, readNewSeries } from "@shared/new-series.ts";
import { groupsOf } from "@shared/studio.ts";
import { lessonAt, lookAt, typing, type UrlInfo } from "@shared/url-look.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Group, useOptions } from "./parts.tsx";
import { UNSORTED } from "@shared/where.ts";

/** 這張卡現在選的系列、中心底下，哪些網址用過了；換了才再問一次，拿到新的以前先留著舊的。 */
export function useUrls(): UrlInfo | undefined {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  // 名稱只有寫了年份才會影響自動的號碼：沒有就不用帶，不會打一個字問一次。
  const now = withQuery("/studio/urls", { id: desk.fresh ? undefined : desk.id, series: x.series, unit: x.hosts[0]?.unit, starts: x.starts, title: /(?:19|20)\d{2}/.test(x.title) ? x.title : undefined });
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
const LATER = "號碼在發布那一刻才確定，發布以後再複製";
/** 這張卡現在算出來的網址。還在問伺服器的時候，先給網站上現在的那一個。 */
function useCourseUrl(): (UrlBoxProps & { info?: UrlInfo }) | null {
  const desk = useDesk();
  const own = useDoc((d) => d.course.url);
  const was = desk.course.use((x) => x.path);
  const info = useUrls();
  if (!info) return desk.fresh ? null : { path: was, live: true };
  const look = lookAt(own, info);
  const bad = look.tone === "bad" || look.tone === "off" ? look.say : undefined;
  return { path: look.main, also: look.also, say: look.say, bad, live: !desk.fresh && look.main === was, wait: look.sure ? undefined : LATER, info };
}
function UrlLive() {
  const x = useCourseUrl();
  return x && <UrlBox path={x.path} also={x.also} say={x.say} bad={x.bad} live={x.live} wait={x.wait} />;
}
/** 名稱下面的那一行：一直看得到，選系列、改網址當下就跟著變；要改到「進階 › 網址」。 */
export function CourseUrl() {
  const x = useCourseUrl();
  return x && <UrlBox line path={x.path} bad={x.bad} live={x.live} wait={x.wait} />;
}
/** 一筆教材自己的網址：課程網址後面加號碼。 */
export function LessonUrl({ id }: { id: string }) {
  const desk = useDesk();
  const order = useDoc((d) => d.order);
  const x = useCourseUrl();
  if (!x?.info) return null;
  const { path, given } = lessonAt(x.path!, x.info, id, groupsOf(order).flatMap((g) => g.lessons));
  return <UrlBox line path={path} bad={x.bad} live={x.live && given && !desk.fresh} wait={given ? x.wait : LATER} />;
}
