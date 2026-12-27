/** 網址打一個字就看得到完整的網址（杜杜龍 2026-12-27）；發布過的，按一下就分享或複製。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { fullUrl, Icon, Press, shareIcon, shareLink, Text } from "@kit/ui";
import { lookAt, type UrlInfo } from "@shared/url-look.ts";
import { useDesk, useDoc } from "./desk.ts";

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
  return data ?? kept;
}
const bare = (path: string): string => decodeURI(fullUrl(path)).replace(/^https?:\/\//, "");

export function UrlLive() {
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
  const body = (
    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
      <Text variant="caption" bold tone={bad ? "danger" : "accent"}>
        {bad ? "這個網址不能用" : live ? "現在的網址（按一下分享或複製）" : "發布後的網址"}
      </Text>
      <Text bold selectable={!live} style={{ overflowWrap: "anywhere" } as object}>
        {look.main ? bare(look.main) : "發布後自動給一個"}
      </Text>
      {look.also ? <Text variant="callout" style={{ overflowWrap: "anywhere" } as object}>{`${bare(look.also)}（也打得開）`}</Text> : null}
      <Text variant="caption" tone={bad ? "danger" : "muted"}>
        {live && look.tone === "auto" ? "這是自動給的，想自己取就打在上面" : look.say}
      </Text>
    </View>
  );
  const box = { flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(56), borderRadius: 14, backgroundColor: bad ? c.dangerSoft : c.accentSoft, padding: sp(12) } as const;
  return live ? (
    <Press squeeze="row" label={`分享網址 ${bare(was)}`} onPress={() => void shareLink({ title: desk.doc.course.title, url: was })} style={box}>
      {body}
      <Icon name={shareIcon()} size={20} color={c.accentText} />
    </Press>
  ) : (
    <View aria-live="polite" style={box}>
      {body}
    </View>
  );
}
