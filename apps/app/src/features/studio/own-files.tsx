/** Google 雲端的原始檔案：維持連結，或存一份進行動大學（杜杜龍 2026-12-27）。選之前先說有幾個、多大、每個月多少錢。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, flashText, SegmentTabs, Text } from "@kit/ui";
import { twdText } from "@shared/cost.ts";
import { googleFile } from "@shared/links.ts";
import type { OriginalsGuess, OriginalsState } from "@shared/studio-api.ts";
import { sizeText } from "@shared/text.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Group, Hint } from "./parts.tsx";

const WAYS = [{ key: "link", label: "維持連結" }, { key: "own", label: "搬進行動大學" }] as const;
export function OwnChoice({ value, urls, onChange, why }: { value: boolean; /** 還是連結的那些。 */ urls: readonly string[]; onChange: (own: boolean) => void; why?: string }) {
  const { sp } = useTheme();
  return (
    <Group title="原始檔案" hint={why}>
      <View style={{ gap: sp(8), opacity: why ? 0.5 : 1 }}>
        <SegmentTabs options={WAYS} value={value ? "own" : "link"} onChange={(k) => (why ? undefined : onChange(k === "own"))} />
        <Hint>{value ? "發布後在背景存一份進來，這張卡裡的 Google 檔案都會搬；以後就算原本的擁有者刪掉，這裡還是打得開。" : "打開的是原本的 Google 網址，不佔空間；原本的擁有者刪掉或改成不公開，這裡就打不開。"}</Hint>
        <Cost urls={urls} />
      </View>
    </Group>
  );
}
/** 有幾個、多大、每個月最多多少錢。 */
function Cost({ urls }: { urls: readonly string[] }) {
  const ask = JSON.stringify([...new Set(urls.filter((u) => googleFile(u)))]);
  const [got, setGot] = useState<{ ask: string; say: string } | null>(null);
  useEffect(() => {
    if (ask === "[]") return;
    let on = true;
    const t = setTimeout(() => void api<OriginalsGuess>("POST", "/studio/originals", { urls: JSON.parse(ask) as string[] }).then(sayGuess, errorText).then((say) => on && setGot({ ask, say })), 400);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [ask]);
  return ask === "[]" ? null : (
    <Text variant="callout" bold>
      {got?.ask === ask ? got.say : "正在算要多少空間…"}
    </Text>
  );
}
function sayGuess(g: OriginalsGuess): string {
  if (!g.n) return "這些檔案都搬不動（沒有開放、不給下載，或是影片），會維持連結。";
  const size = [g.bytes ? sizeText(g.bytes) : "", g.native ? `${g.native} 個 Google 簡報、文件要搬的時候才知道多大` : ""].filter(Boolean).join("，另外 ");
  const cost = twdText(g.usd);
  return `搬進來的話：${g.n} 個檔案（${size}），每個月${cost.startsWith("不到") ? "" : "最多 "}${cost}。${g.no ? `另外 ${g.no} 個搬不動，會維持連結。` : ""}`;
}

/** 課程設定「進階」裡的那一格：選哪一種、搬到哪裡了。 */
export function OwnFiles() {
  const desk = useDesk();
  const own = useDoc((d) => d.course.ownFiles);
  const lessons = useDoc((d) => d.lessons);
  const { owner } = desk.course.use((x) => x.can);
  const links = Object.values(lessons).flatMap((l) => l.files.flatMap((f) => (f.kind === "link" && f.url && googleFile(f.url) ? [f.url] : [])));
  if (!owner) return null;
  return (
    <>
      <OwnChoice value={own} urls={links} onChange={(v) => desk.field("ownFiles", v)} why={desk.whyCourse("ownFiles")} />
      {desk.fresh ? null : <Moved id={desk.id} />}
    </>
  );
}
function Moved({ id }: { id: string }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const path = `/studio/courses/${id}/originals`;
  const { data } = useApi<OriginalsState>(path, { fresh: 0 });
  const left = data?.left ?? 0;
  // 還在搬的時候每 15 秒看一次；搬完把這張卡換成最新的。
  const { data: now } = useApi<OriginalsState>(left && !data?.later ? path : null, { poll: 15 });
  const x = now ?? data;
  const [busy, setBusy] = useState(false);
  const { done, stuck } = x ?? { done: 0, stuck: [] };
  if (!x || (!done && !left && !stuck.length)) return null;
  const again = async () => {
    setBusy(true);
    try {
      await api("POST", path);
      await refresh(path);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <View aria-live="polite" style={{ gap: sp(6) }}>
      <Text variant="callout">{[done ? `已經搬好 ${done} 個（${sizeText(x.bytes)}）` : "", x.left ? (x.later ? `${x.left} 個已經排好，這一版正式上線以後才會開始搬` : `還有 ${x.left} 個在排隊，可以先離開`) : ""].filter(Boolean).join("，")}</Text>
      {stuck.length ? (
        <>
          <Text variant="callout" bold>{`${stuck.length} 個搬不動，維持連結：`}</Text>
          {stuck.slice(0, 8).map((s, i) => (
            <Hint key={i}>
              ・{s.name}：{s.why}
            </Hint>
          ))}
          {stuck.length > 8 ? <Hint>…還有 {stuck.length - 8} 個</Hint> : null}
          <View style={{ flexDirection: "row" }}>
            <Button size="small" variant="secondary" label="再試一次" loading={busy} onPress={() => void again().then(() => desk.reload())} />
          </View>
        </>
      ) : null}
    </View>
  );
}
