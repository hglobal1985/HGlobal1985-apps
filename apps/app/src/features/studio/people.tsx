/** 分享人：打字馬上找（上台過的排前面，名冊上的會員也找得到），獎銜、傳統職業自動帶；不是會員的直接打名字。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, Field, Fold, Icon, IconButton, lazyPart, Press, Select, SheetRow, SheetScroll, SwitchRow, Text, useSheetDismiss } from "@kit/ui";
import type { PersonPick } from "@shared/studio-api.ts";
import { LIMITS, type PersonDoc } from "@shared/studio.ts";
import { norm } from "@shared/text.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Group, Hint, useOptions } from "./parts.tsx";

/** 一個人的照片（全站同一份，管理的畫面在 features/people）。 */
const PersonPhotos = lazyPart(() => import("../people/photos"));
const MAX_SHOW = 40;
const docOf = ({ pic: _p, center: _c, count: _n, linked: _l, ...p }: PersonPick): PersonDoc => p;
const keyOf = (p: Pick<PersonDoc, "id" | "name" | "member">): string => p.id || p.member || p.name;

/** 名字一顆一顆；點了看細節、最後一顆是「加分享人」。 */
export function PeopleChips({ id, onDetail }: { id: string; onDetail: () => void }) {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const people = useDoc((d) => d.lessons[id]?.people) ?? [];
  const pics = useOptions()?.people;
  const [open, setOpen] = useState(false);
  const why = desk.whyLesson(id, "people");
  const pill = { minHeight: sz(44), borderRadius: 22, flexDirection: "row", alignItems: "center", gap: sp(7) } as const;
  return (
    <Group title="分享人" hint={why}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {people.map((p) => (
          <View key={keyOf(p)} style={{ ...pill, backgroundColor: c.surfaceMuted, paddingLeft: sp(5) }}>
            <Press squeeze="row" label={`${p.name}的細節`} onPress={onDetail} style={{ flexDirection: "row", alignItems: "center", gap: sp(7), paddingRight: why ? sp(12) : 0 }}>
              <Avatar name={p.name} src={pics?.find((x) => x.id && x.id === p.id)?.pic} size={32} />
              <Text bold>{p.name}</Text>
              {p.role === "host" ? (
                <Text variant="caption" tone="muted">
                  主持
                </Text>
              ) : null}
            </Press>
            {why ? null : <IconButton icon="ph-x-bold" size={15} color={c.textMuted} label={`拿掉${p.name}`} onPress={() => desk.lesson(id, { people: people.filter((x) => x !== p) }, "")} />}
          </View>
        ))}
        {why ? null : (
          <Press onPress={() => setOpen(true)} style={{ ...pill, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.accent, paddingHorizontal: sp(14) }}>
            <Icon name="ph-user-plus-bold" size={18} color={c.accentText} />
            <Text bold tone="accent">
              加分享人
            </Text>
          </Press>
        )}
      </View>
      {open ? <PeoplePicker had={people} onClose={() => setOpen(false)} onPick={(p) => desk.lesson(id, { people: [...people, p] }, "")} /> : null}
    </Group>
  );
}

export function PeoplePicker({ had, onPick, onClose }: { had: readonly PersonDoc[]; onPick: (p: PersonDoc) => void; onClose: () => void }) {
  return (
    <BottomSheet title="加分享人" tall scroll={false} onClose={onClose}>
      <Finder had={had} onPick={onPick} />
    </BottomSheet>
  );
}
function Finder({ had, onPick }: { had: readonly PersonDoc[]; onPick: (p: PersonDoc) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [q, setQ] = useState("");
  const word = norm(q);
  const ranks = useOptions()?.ranks;
  const all = useOptions()?.people;
  const mine = useMemo(() => (all ?? []).filter((p) => !word || norm(p.name).includes(word) || norm(p.center).includes(word)), [all, word]);
  // 上台過的裡面沒有，再去名冊找（兩個字以上）。
  const more = useApi<{ items: PersonPick[] }>([...word].length >= 2 ? `/studio/people?q=${encodeURIComponent(q.trim())}` : null, { keep: true });
  const members = word && more.data ? more.data.items.filter((p) => !mine.some((x) => x.member && x.member === p.member)) : [];
  const taken = (p: PersonDoc) => had.some((x) => (p.id ? x.id === p.id : p.member ? x.member === p.member : !x.id && !x.member && norm(x.name) === norm(p.name)));
  const row = (p: PersonPick) => (
    <SheetRow
      key={keyOf(p)}
      leading={<Avatar name={p.name} src={p.pic} size={42} />}
      title={p.name}
      subtitle={[ranks?.find((r) => r.code === p.rank)?.name ?? "", p.title, p.center, p.count ? `分享過 ${p.count} 次` : "名冊上的會員"].filter(Boolean).join("・")}
      why={taken(p) ? "已經加進來了" : undefined}
      onPress={() => close(() => onPick(docOf(p)))}
    />
  );
  const exact = [...mine, ...members].some((p) => norm(p.name) === word);
  const name = q.trim().slice(0, LIMITS.person);
  return (
    <View style={{ gap: sp(8), flex: 1, minHeight: 0 }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="打名字，或中心" autoFocus />
      <SheetScroll>
        {mine.slice(0, MAX_SHOW).map(row)}
        {members.map(row)}
        {name && !exact && !more.loading ? <SheetRow icon="ph-user-plus-bold" title={`新增「${name}」`} subtitle="名冊上找不到這個人，直接用這個名字" onPress={() => close(() => onPick({ id: "", name, role: "speaker", rank: "", title: "", face: false }))} /> : null}
        {!word && mine.length > MAX_SHOW ? <Hint>還有 {mine.length - MAX_SHOW} 位，打名字就會出現</Hint> : null}
      </SheetScroll>
    </View>
  );
}

/** 他的照片：頭像、聲音教材的封面都用這幾張，換了全站一起換。第一次上台、還沒發布的人，發布後才能放。 */
export function FacePhotos({ p }: { p: PersonDoc }) {
  return (
    <Fold nest title={`${p.name}的照片`} sub="頭像、聲音檔的封面會用到，可以放很多張">
      {p.id ? <PersonPhotos person={p.id} /> : <Hint>先發布這門課，之後就可以在這裡放他的照片</Hint>}
    </Fold>
  );
}

/** 每一位的細節：獎銜、傳統職業、是不是主持人、用他的照片當封面。 */
export function PeopleForm({ id }: { id: string }) {
  const desk = useDesk();
  const { c, sp } = useTheme();
  const people = useDoc((d) => d.lessons[id]?.people) ?? [];
  const options = useOptions();
  const why = desk.whyLesson(id, "people");
  const put = (i: number, patch: Partial<PersonDoc>) => desk.lesson(id, { people: people.map((p, k) => (k === i ? { ...p, ...patch } : patch.face ? { ...p, face: false } : p)) }, `l:${id}.people.${i}.${Object.keys(patch).join()}`);
  const move = (i: number, by: number) => {
    const next = [...people];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    desk.lesson(id, { people: next }, "");
  };
  return (
    <View style={{ gap: sp(14) }}>
      <PeopleChips id={id} onDetail={() => undefined} />
      {people.map((p, i) => {
        const known = options?.people.find((x) => x.id && x.id === p.id);
        const member = !!(known?.linked || p.member);
        return (
          <View key={keyOf(p)} style={{ gap: sp(12), padding: sp(14), borderRadius: 18, borderWidth: 1, borderColor: c.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
              <Avatar name={p.name} src={known?.pic} size={44} />
              <View style={{ flex: 1 }}>
                <Text variant="headline">{p.name}</Text>
                <Hint>{member ? "會員：獎銜會跟著會員中心更新" : "名冊上沒有這個人"}</Hint>
              </View>
              {people.length > 1 && !why ? <IconButton icon="ph-arrow-up-bold" size={18} label={`${p.name}往前`} disabled={i === 0} onPress={() => move(i, -1)} /> : null}
            </View>
            <Select label="上台時的獎銜" value={p.rank || null} options={(options?.ranks ?? []).map((r) => ({ key: r.code, label: r.name }))} placeholder={member ? "照會員中心現在的" : "沒有獎銜"} onChange={(rank) => put(i, { rank })} onClear={() => put(i, { rank: "" })} disabled={!!why} />
            <Field label="上台時的傳統職業" value={p.title} onChange={(title) => put(i, { title })} max={LIMITS.personTitle} placeholder="例如：國小老師、護理師" disabled={!!why} />
            <SwitchRow label="這位是主持人" value={p.role === "host"} onChange={(v) => put(i, { role: v ? "host" : "speaker" })} disabled={!!why} />
            <SwitchRow label="用他的照片當封面" sub="沒有影片畫面的時候（例如聲音檔）用得到" value={p.face} onChange={(face) => put(i, { face })} disabled={!!why} />
            <FacePhotos p={p} />
          </View>
        );
      })}
    </View>
  );
}
