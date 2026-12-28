/**
 * 個人頁：個人資訊卡、三顆按鈕、自我介紹、問 AI、他的分享。會員、上過台但還不是會員的人都是這一頁。
 * 網址是會員代碼（/TW1234567）或 /speaker001；/person/編號、舊的 /people?sub= 會自己轉過來。
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { LessonLine } from "@kit/content";
import { api, useApi, useMore } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useLayout, useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, EmptyState, ErrorView, lazyPart, Lightbox, List, Loading, Screen, Section, Text } from "@kit/ui";
import type { LessonRow } from "@shared/content.ts";
import { isSuper } from "@shared/member.ts";
import type { PersonPage as Page } from "@shared/people.ts";
import { faceNow, keyOf } from "@/shell/faces-core.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { AddButton } from "../lists/add.tsx";
import { PersonCard } from "../me/person-card.tsx";
import { ShareButton } from "../share/share-button.tsx";
import { Acts } from "./acts.tsx";

const About = lazyPart(() => import("./about"));
const FansSheet = lazyPart(() => import("../me/fans-sheet"));
const PersonAsk = lazyPart(() => import("../ask/person-ask"));
const PersonPhotos = lazyPart(() => import("./photos"));
const Picks = lazyPart(() => import("./picks"));

export default function PersonPage({ id }: ShortProps) {
  const url = `/people/${id}`;
  const { viewer } = useSession();
  const { c, sp } = useTheme();
  const { split } = useLayout();
  const { data: d, fail, reload } = useApi<Page>(url);
  // 第一頁跟著個人資料一起來；捲到底才拿後面的。
  const [deep, setDeep] = useState(false);
  const rest = useMore<LessonRow>(deep && d?.next ? `${url}?from=${encodeURIComponent(d.next)}` : null);
  const [open, setOpen] = useState<"fans" | "face" | "photos" | null>(null);
  const person = d ? (d.person ?? d.who.id) : null;
  useEffect(() => {
    if (person) void api("POST", "/view", { kind: "person", id: person }).catch(() => undefined);
  }, [person]);
  if (!d)
    return (
      <Screen title="個人頁" up="/find?tab=people">
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <Loading />}
      </Screen>
    );
  const { who } = d;
  const close = () => setOpen(null);
  const top = (
    <View style={{ gap: sp(14) }}>
      {d.me ? (
        <Card style={{ backgroundColor: c.accentSoft }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
            <Text variant="callout" style={{ flex: 1 }}>
              這是別人看到的你
            </Text>
            <Button size="small" variant="secondary" label="回「我的」" onPress={() => go("/me")} />
          </View>
        </Card>
      ) : null}
      <PersonCard
        who={who}
        learn={d.learn}
        fans={d.follow.n}
        onFans={() => setOpen("fans")}
        onAvatar={d.photos ? () => setOpen("photos") : d.faces.length ? () => setOpen("face") : undefined}
        onName={isSuper(viewer) && d.person ? () => go(`/admin/speakers?id=${d.person}`) : undefined}
      />
      <Acts d={d} url={url} />
      {d.joined ? <About id={who.id} /> : null}
      {d.person ? <PersonAsk personId={d.person} name={who.name} /> : null}
    </View>
  );
  const picks = d.joined ? <Picks id={who.id} me={d.me} /> : null;
  const list = (
    <Section title={d.me ? "你的分享" : "他的分享"} icon="ph-microphone-stage-fill" count={d.total}>
      <List
        items={[...d.items, ...rest.items]}
        keyOf={(l) => l.id}
        rowHeight={96}
        more={d.next && !deep ? () => setDeep(true) : rest.more}
        empty={<EmptyState compact icon="mic-outline" title="還沒有分享" body={d.me ? "你上台分享的影片上架以後，會自己出現在這裡。" : "他上台分享的影片上架以後，會自己出現在這裡。"} />}
        render={(l) => <LessonLine row={l} action={<AddButton what={{ kind: "lesson", id: l.id }} title={l.title} />} />}
      />
    </Section>
  );
  return (
    <Screen
      title={who.name}
      up="/find?tab=people"
      width={split ? "wide" : "read"}
      onRefresh={reload}
      right={
        <>
          {d.person ? <AddButton what={{ kind: "person", id: d.person }} title={who.name} /> : null}
          <ShareButton title={[who.name, who.rankName].filter(Boolean).join(" ")} url={d.path} />
        </>
      }
    >
      {split ? (
        <View style={{ flexDirection: "row", gap: sp(28), alignItems: "flex-start" }}>
          <View style={{ width: 400 }}>{top}</View>
          <View style={{ flex: 1, minWidth: 0, gap: sp(20) }}>
            {picks}
            {list}
          </View>
        </View>
      ) : (
        <>
          {top}
          {picks}
          {list}
        </>
      )}
      {open === "fans" ? <FansSheet id={who.id} title={`訂閱${who.name}的人`} onClose={close} /> : null}
      {open === "face" ? <Lightbox items={d.faces.map((f) => ({ url: f.big, caption: who.name }))} start={faceNow.get(keyOf(d.faces[0]!.url)) ?? 0} onClose={close} /> : null}
      {open === "photos" && d.person ? (
        <BottomSheet title={who.name} onClose={close}>
          <PersonPhotos person={d.person} />
        </BottomSheet>
      ) : null}
    </Screen>
  );
}
