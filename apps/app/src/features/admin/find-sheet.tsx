/** 找東西：後台的功能、會員、課程一起找。可以打字，也可以按麥克風直接講一句話。沒打字時列常用的。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { TileLine } from "@kit/content";
import { Avatar, BottomSheet, Card, Field, IconButton, ListRow, LoadingRow, Section, Text, useSheetDismiss } from "@kit/ui";
import { VoiceButton } from "@kit/voice";
import type { PersonRow } from "@shared/admin.ts";
import { isSuper } from "@shared/member.ts";
import { canPage, PAGES, pageOf, ROOMS } from "@shared/pages/index.ts";
import { seekPages } from "@shared/pages/seek.ts";
import type { FoundKind, SearchPage } from "@shared/walk/search.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { Often, pageLook } from "./often.tsx";
import { whoText } from "./parts/person-pick.tsx";

/** 每一種先列幾筆，夠點到就好；要慢慢看就去前台的搜尋。 */
const SHOW: Partial<Record<FoundKind, number>> = { course: 5, lesson: 4, series: 3, brand: 2, center: 3, person: 3, recipe: 2, file: 2 };
const KINDS = Object.keys(SHOW) as FoundKind[];
const PAGE_MAX = 5;

export default function FindSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="找東西" tall onClose={onClose}>
      <Find />
    </BottomSheet>
  );
}
function Find() {
  const { sp, tint } = useTheme();
  const { viewer } = useSession();
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  // 打字停一下才去問伺服器；後台的功能在手機裡就找得到，不用等。
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const people = useApi<{ items: PersonRow[] }>(q && isSuper(viewer) ? withQuery("/admin/people", { q, all: "1" }) : null, { keep: true });
  const found = useApi<SearchPage>(q ? withQuery("/search", { q }) : null, { keep: true });
  const to = (path: string) => close(() => go(path));
  const pages = seekPages(PAGES.filter((p) => canPage(viewer, p.code)), text).slice(0, PAGE_MAX);
  const who = q ? (people.data?.items ?? []).slice(0, 5) : [];
  // 已經找到功能了，「差不多像」的課就不用再列。
  const near = pages.length > 0 && found.data?.how === "near";
  const tiles = q && !near ? KINDS.flatMap((k) => (found.data?.groups.find((g) => g.kind === k)?.items ?? []).slice(0, SHOW[k])) : [];
  const waiting = !!text.trim() && (q !== text.trim() || people.loading || found.loading || people.busy || found.busy);
  return (
    <View style={{ gap: sp(16) }}>
      <Field kind="search" label="找人、找課、找設定" value={text} onChange={setText} placeholder="例如：徽章、王範例、銅章會議" autoFocus right={<VoiceButton onText={setText} />} />
      {text.trim() ? null : (
        <>
          <Often max={8} onGo={to} />
          <Text variant="callout" tone="muted">
            打一兩個字就會列出來；也可以按麥克風直接講，例如「我要改徽章」。
          </Text>
        </>
      )}
      {pages.length ? (
        <Section title="功能" look="plain">
          <Card gap={0}>
            {pages.map((p, i) => {
              const look = pageLook(p);
              return <ListRow key={p.code} line={i < pages.length - 1} title={p.title} subtitle={p.hint} note={ROOMS.find((r) => r.key === p.room)?.label} icon={look.icon} iconColor={tint(look.tint)} onPress={() => to(p.path)} />;
            })}
          </Card>
        </Section>
      ) : null}
      {who.length ? (
        <Section title="會員" look="plain">
          <Card gap={0}>
            {who.map((p, i) => (
              <ListRow key={p.id} line={i < who.length - 1} title={p.name} subtitle={whoText(p)} leading={<Avatar name={p.name} src={p.avatar} />} onPress={() => to(personPath(p.id))} />
            ))}
          </Card>
        </Section>
      ) : null}
      {tiles.length ? (
        <Section title="內容" look="plain">
          <View style={{ gap: sp(10) }}>
            {tiles.map((t) => (
              <TileLine key={`${t.kind}:${t.id}`} tile={t} onPress={() => to(t.path)} href="" action={<Edit t={t} to={to} />} />
            ))}
          </View>
        </Section>
      ) : null}
      {waiting ? <LoadingRow /> : text.trim() && !pages.length && !who.length && !tiles.length ? <Text tone="muted">{`找不到「${text.trim()}」，換一個字試試。`}</Text> : null}
    </View>
  );
}
/** 會員頁做好以前，先看他「為什麼看不到」。 */
const personPath = (id: string): string => (pageOf("people") ? `/admin/people/${id}` : withQuery("/admin/why", { who: id }));
/** 課程多一顆「編輯」。 */
function Edit({ t, to }: { t: Tile; to: (path: string) => void }) {
  return t.kind === "course" ? <IconButton icon="ph-pencil-simple" label={`編輯 ${t.title}`} onPress={() => to(`/studio/${t.id}`)} /> : null;
}
