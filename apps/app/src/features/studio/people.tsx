/** 分享人：打字馬上找（上台過的排前面，名冊上的會員也找得到），獎銜、傳統職業自動帶；不是會員的直接打名字。 */
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, confirmAsk, Field, Fold, Icon, lazyPart, Menu, Press, Select, SheetRow, SheetScroll, SortList, SwitchRow, Text, useSheetDismiss } from "@kit/ui";
import type { PersonPick } from "@shared/studio-api.ts";
import { LIMITS, type PersonDoc } from "@shared/studio.ts";
import { norm } from "@shared/text.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Jobs } from "./jobs.tsx";
import { higher, useMemberSync } from "./member-sync.ts";
import { Group, Hint, useOptions } from "./parts.tsx";

/** 一個人的照片（全站同一份，管理的畫面在 features/people）。 */
const PersonPhotos = lazyPart(() => import("../people/photos"));
const MAX_SHOW = 40;
const docOf = ({ pic: _p, center: _c, count: _n, linked: _l, who: _w, jobs: _j, ...p }: PersonPick): PersonDoc => p;
const keyOf = (p: Pick<PersonDoc, "id" | "name" | "member">): string => p.id || p.member || p.name;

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
  // 獎銜、傳統職業要帶他現在最新的：每次打開都重新拿一次。
  useEffect(() => void refresh("/studio/options"), []);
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
function FacePhotos({ p }: { p: PersonDoc }) {
  return (
    <Fold nest title={`${p.name}的照片`} sub="頭像、聲音檔的封面會用到，可以放很多張">
      {p.id ? <PersonPhotos person={p.id} /> : <Hint>先發布這門課，之後就可以在這裡放他的照片</Hint>}
    </Fold>
  );
}

/**
 * 「分享人」分頁：一人一列，拖左邊的把手（或選單的往上、往下）換順序，網站上就照這個順序；點名字打開他的細節。
 * 加人、拿掉、換順序、獎銜、傳統職業、照片都只在這一頁。
 */
export function PeopleForm({ id }: { id: string }) {
  const desk = useDesk();
  const { c, sz, sp } = useTheme();
  const people = useDoc((d) => d.lessons[id]?.people) ?? NOBODY;
  const [add, setAdd] = useState(false);
  /** 打開細節的那一位；只有一位的時候直接打開。 */
  const [open, setOpen] = useState<string | null>(people.length === 1 ? keyOf(people[0]!) : null);
  const why = desk.whyLesson(id, "people");
  const save = (next: PersonDoc[]) => desk.lesson(id, { people: next }, "");
  const move = (i: number, by: number) => {
    const next = [...people];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    save(next);
  };
  const put = (i: number, patch: Partial<PersonDoc>) => desk.lesson(id, { people: people.map((p, k) => (k === i ? { ...p, ...patch } : patch.face ? { ...p, face: false } : p)) }, `l:${id}.people.${i}.${Object.keys(patch).join()}`);
  return (
    <Group title="分享人" hint={why ?? (people.length > 1 ? "拖左邊的點點就能換順序，網站照這個順序排" : undefined)}>
      <SortList
        items={people}
        keyOf={keyOf}
        label={(p) => p.name}
        onChange={save}
        disabled={!!why}
        gripTop={sz(52) + sp(12)}
        render={(p, i) => (
          <One
            p={p}
            why={why}
            open={open === keyOf(p)}
            first={i === 0}
            last={i === people.length - 1}
            onOpen={() => setOpen((k) => (k === keyOf(p) ? null : keyOf(p)))}
            onMove={(by) => move(i, by)}
            onDrop={() => save(people.filter((x) => x !== p))}
            onPut={(patch) => put(i, patch)}
          />
        )}
      />
      {why ? null : (
        <Press onPress={() => setAdd(true)} style={{ minHeight: sz(48), borderRadius: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(7), borderWidth: 1.5, borderStyle: "dashed", borderColor: c.accent }}>
          <Icon name="ph-user-plus-bold" size={18} color={c.accentText} />
          <Text bold tone="accent">
            加分享人
          </Text>
        </Press>
      )}
      {add ? <PeoplePicker had={people} onClose={() => setAdd(false)} onPick={(p) => save([...people, p])} /> : null}
    </Group>
  );
}
const NOBODY: PersonDoc[] = [];
type OneProps = { p: PersonDoc; why?: string | undefined; open: boolean; first: boolean; last: boolean; onOpen: () => void; onMove: (by: number) => void; onDrop: () => void; onPut: (patch: Partial<PersonDoc>) => void };
/** 一位分享人：名字那一列，和打開以後的獎銜、傳統職業、主持人、照片。 */
function One({ p, why, open, first, last, onOpen, onMove, onDrop, onPut }: OneProps) {
  const { c, sz, sp } = useTheme();
  const options = useOptions();
  const said = options?.people.find((x) => x.id && x.id === p.id);
  // 從名冊挑的會員、還沒上台過：登記的獎銜和傳統職業另外問，不然改的時候會以為他什麼都沒登記。
  const book = useApi<{ items: PersonPick[] }>(options && !said && p.member ? `/studio/people?q=${encodeURIComponent(p.name)}` : null, { fresh: 60 });
  const known = said ?? book.data?.items.find((x) => x.member === p.member);
  const member = !!(known?.linked || p.member);
  const rank = options?.ranks.find((r) => r.code === p.rank)?.name ?? "";
  const now = options?.ranks.find((r) => r.code === known?.rank)?.name;
  const sync = useMemberSync(known?.who ?? p.member ?? null, p.name);
  /** 和會員資料不一樣才問（杜杜龍 2026-12-30）：比較低＝只改這一場；比較高＝問要不要一起更新會員的最高獎銜。 */
  const pickRank = async (v: string) => {
    const at = (code: string | undefined) => options?.ranks.findIndex((r) => r.code === code) ?? -1;
    const [to, had] = [options?.ranks.find((r) => r.code === v)?.name ?? "", known?.linked ? known.rank : ""];
    if (!member || !known || v === had) return onPut({ rank: v });
    const up = !had || higher(options?.ranks ?? [], at(v), at(had));
    if (!up) return (await confirmAsk(`目前最高獎銜是「${now}」，這場要顯示「${to}」嗎？`, "只改這一場，會員資料不變。", `顯示${to}`)) ? onPut({ rank: v }) : undefined;
    if (!sync.can) return (await confirmAsk(`「${to}」比會員資料的「${now ?? "沒有獎銜"}」高，這場要這樣顯示嗎？`, "會員資料要由總部更新，這裡只改這一場。", `顯示${to}`)) ? onPut({ rank: v }) : undefined;
    if (!(await confirmAsk(`「${to}」高於會員資料的「${now ?? "沒有獎銜"}」，要更新對方的最高獎銜嗎？`, `按確定，${p.name}的會員資料會一起更新。`, "更新"))) return;
    if (await sync.save({ rank: v }, `已更新${p.name}的最高獎銜`)) onPut({ rank: v });
  };
  return (
    <View style={{ paddingVertical: sp(6) }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Press squeeze="row" label={`${p.name}的細節`} aria-expanded={open} onPress={onOpen} style={{ flex: 1, minWidth: 0, minHeight: sz(52), flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Avatar name={p.name} src={known?.pic} size={42} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text bold lines={1}>
              {p.name}
            </Text>
            <Text variant="caption" tone="muted" lines={1}>
              {[p.role === "host" ? "主持人" : "", rank, p.title].filter(Boolean).join("・") || (member ? "會員" : "名冊上沒有這個人")}
            </Text>
          </View>
          <Icon name={open ? "ph-caret-up-bold" : "ph-caret-down-bold"} size={16} color={c.textMuted} />
        </Press>
        {why ? null : (
          <Menu
            label={`「${p.name}」的更多動作`}
            items={[!first && { label: "往上移", icon: "ph-arrow-up-bold", onPress: () => onMove(-1) }, !last && { label: "往下移", icon: "ph-arrow-down-bold", onPress: () => onMove(1) }, { label: "拿掉", icon: "ph-trash-bold", danger: true, onPress: onDrop }]}
          />
        )}
      </View>
      {open ? (
        <View style={{ gap: sp(12), paddingTop: sp(10), paddingBottom: sp(12), paddingRight: sp(4) }}>
          <Select label="上台時的獎銜" value={p.rank || null} options={(options?.ranks ?? []).map((r) => ({ key: r.code, label: r.name }))} placeholder={member ? "照會員中心現在的" : "沒有獎銜"} hint={member ? `會員資料現在是「${now ?? "沒有獎銜"}」；不選的話，會跟著會員中心更新` : undefined} onChange={(v) => void pickRank(v)} onClear={() => onPut({ rank: "" })} disabled={!!why} />
          <Jobs p={p} known={known} why={why} onPut={onPut} />
          <SwitchRow label="這位是主持人" value={p.role === "host"} onChange={(v) => onPut({ role: v ? "host" : "speaker" })} disabled={!!why} />
          <SwitchRow label="用他的照片當封面" sub="沒有影片畫面的時候（例如聲音檔）用得到" value={p.face} onChange={(face) => onPut({ face })} disabled={!!why} />
          <FacePhotos p={p} />
        </View>
      ) : null}
    </View>
  );
}
