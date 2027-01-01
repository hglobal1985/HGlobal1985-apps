/** 整張卡的設定：手機在下面升起的面板裡、電腦在右邊，內容是同一份。被系列固定、或沒有權限改的欄位是灰色，下面寫原因。 */
import { useMemo } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { AutoFold, Button, Check, Chips, DateSelect, Field, lazyPart, SegmentTabs, Select, SpecialRules, SwitchRow } from "@kit/ui";
import { HEAD_LABEL, VIEW_SCOPE_LABEL, type ViewScope } from "@shared/gate.ts";
import { newSeries, readNewSeries, SERIES_NAME } from "@shared/new-series.ts";
import { seriesInOrder } from "@shared/series-order.ts";
import { LIMITS } from "@shared/studio.ts";
import { twDay } from "@shared/time.ts";
import { centerBelong, isAmway, UNSORTED } from "@shared/where.ts";
import { Downloads, Kinds } from "./who.tsx";
import { ArtField } from "./art.tsx";
import { courseHome } from "./art-send.ts";
import { CourseMore } from "./course-more.tsx";
import { Enroll } from "./course-enroll.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { lessonDay, lessonDayText } from "./lesson-day.ts";
import { Many } from "./many.tsx";
import { Group, Hint, SeriesDoor, type Tab, useCourse, useField, useFollow, useOptions } from "./parts.tsx";
import { coursePic } from "./pics.ts";
import { courseTab } from "./publish.ts";
import { SeriesNew } from "./series-new.tsx";
import { CourseUrl } from "./url-live.tsx";
import { WhereTo } from "./where-to.tsx";

const CourseWords = lazyPart(() => import("./course-words"));
const TABS = [
  { key: "base", label: "基本" },
  { key: "time", label: "時間地點" },
  { key: "who", label: "誰能看" },
  { key: "enroll", label: "報名" },
  { key: "look", label: "外觀" },
  { key: "more", label: "進階" },
  { key: "words", label: "逐字稿" },
] as const;
/** 清單直接看，不用報名；時間地點和課程一樣可以填（杜杜龍 2026-12-29）。逐字稿從課程頁搬到這裡（2026-12-30），看得到逐字稿的人才有。 */
export function useCourseTabs(): Tab[] {
  const list = useDoc((d) => d.course.kind === "list");
  const { data: may } = useApi<{ on: boolean }>("/speech/may", { fresh: 600 });
  const bad = useDesk().problems.use((l) => l.filter((p) => p.path.startsWith("c.")).map((p) => courseTab(p.path.slice(2))).join());
  return TABS.filter((t) => (t.key === "enroll" ? !list : t.key !== "words" || !!may?.on)).map((t) => ({ ...t, bad: bad.split(",").includes(t.key) }));
}
/** 「繼承系列卡的設定」：預設打勾（杜杜龍 2026-12-30）。放在選系列的下面、和「誰能看」最上面，是同一個開關。 */
export function Inherit() {
  const desk = useDesk();
  const f = useFollow();
  const on = useDoc((d) => d.course.inherit);
  if (!f) return null;
  const why = desk.whyCourse("inherit");
  return <Check label="繼承系列卡的設定" sub={why ?? (on ? `誰能看、獎銜、下載這些都跟著「${f.name}」；取消打勾就能單獨設定` : "現在用這張卡自己的設定；打勾就會跟著系列")} value={on} onChange={(v) => desk.field("inherit", v)} disabled={!!why} />;
}

export function CourseForm({ tab, bare }: { tab: string; /** 特殊規則、網址已經寫在旁邊那一欄了。 */ bare?: boolean }) {
  const { sp } = useTheme();
  const special = useDesk().course.use((x) => x.special);
  return <AutoFold key={tab} gap={sp(16)}>{bare ? null : <SpecialRules rules={special} />}{tab === "time" ? <Time /> : tab === "who" ? <Who /> : tab === "enroll" ? <Enroll /> : tab === "look" ? <Look /> : tab === "more" ? <CourseMore /> : tab === "words" ? <CourseWords /> : <Base bare={bare} />}</AutoFold>;
}

function Base({ bare }: { bare?: boolean }) {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  const { sp } = useTheme();
  const options = useOptions();
  const [title, series, cats, brands, about] = [useField("title"), useField("series"), useField("cats"), useField("brands"), useField("about")];
  const card = x.head === "brands";
  const list = options?.series ?? [];
  const none = list.find((s) => s.name === UNSORTED);
  // 「未分類」就是沒有選：中心主辦的自動算「教育中心・○○中心」。
  const now = x.series === none?.id ? null : x.series || null;
  const center = centerBelong(x.hosts);
  const owner = desk.course.use((c) => c.can.owner);
  // 剛剛按「新增系列」取的名字：還沒建立，按「發布」才一起建立。
  const born = readNewSeries(x.series);
  const free = card ? undefined : center ? "不選也可以：中心主辦的課會自動歸到教育中心，會員從教育中心、篩選和搜尋都找得到" : "還沒選系列的課，找課看不到。中心主辦的才可以不選，會自動歸到教育中心";
  return (
    <>
      <Group title="名稱和類型" say={x.title} bad={!!title.error}>
        <Field label="名稱" multiline rows={2} value={x.title} onChange={(v) => desk.field("title", v.replace(/\s*\n\s*/g, " "))} max={LIMITS.title} error={title.error} hint={title.why} disabled={!!title.why} autoFocus={desk.fresh && !x.title} />
        {bare ? null : <View style={{ marginTop: -sp(12) }}><CourseUrl /></View>}
        <SegmentTabs options={[{ key: "course", label: "要報名的課程" }, { key: "list", label: "直接看的清單" }]} value={x.kind} onChange={(kind) => (title.why ? undefined : desk.field("kind", kind))} />
      </Group>
      <Group title="系列和專區" say={born?.name ?? list.find((s) => s.id === now)?.name ?? (card ? HEAD_LABEL.brands : center || "還沒選系列")} bad={!!series.error}>
        <Select label="系列" value={now} disabled={!!series.why} hint={series.why ?? (born ? "新的系列，按「發布」的時候一起建立" : now ? undefined : free)} error={series.error} placeholder={card ? `${HEAD_LABEL.brands}的卡不用選系列` : center || "選系列"} options={[...(born ? [{ key: x.series, label: born.name, group: "目前選的" }] : []), ...seriesInOrder(list, now, twDay()).map(({ s, group }) => ({ key: s.id, label: s.title || s.name, count: s.count, group }))]} onChange={(id) => desk.field("series", id, { head: list.find((s) => s.id === id)?.head ?? x.head })} add={owner && !card ? { what: "系列", max: SERIES_NAME, onAdd: (name) => desk.field("series", list.find((s) => s.name === name || s.title === name)?.id ?? newSeries(name), x.hosts.some(isAmway) ? { head: "amway" } : {}) } : undefined} onClear={card ? undefined : () => desk.field("series", none?.id ?? "")} />
        <Inherit />
        <SeriesDoor />
        <SeriesNew />
        <WhereTo />
      </Group>
      <Group title="分類和品牌" say={[...x.cats, ...x.brands.map((k) => options?.brands.find((b) => b.id === k)?.name ?? "")].filter(Boolean).join("、") || "還沒選"} bad={!!cats.error || !!brands.error}>
        <Many title="分類" why={cats.why} hint={cats.error} free picked={x.cats.map((k) => ({ key: k, label: k }))} options={(options?.cats ?? []).map((k) => ({ key: k, label: k }))} onChange={(l) => desk.field("cats", l.map((o) => o.key))} />
        <Many title="品牌" why={brands.why} hint={brands.error} picked={x.brands.map((k) => ({ key: k, label: options?.brands.find((b) => b.id === k)?.name ?? "…" }))} options={(options?.brands ?? []).map((b) => ({ key: b.id, label: b.name }))} onChange={(l) => desk.field("brands", l.map((o) => o.key))} />
      </Group>
      <Group title="說明" say={x.about.split("\n").find(Boolean)?.slice(0, 40) || "還沒寫"} bad={!!about.error}>
        <Field label="說明" multiline rows={4} value={x.about} onChange={(v) => desk.field("about", v)} max={LIMITS.about} error={about.error} disabled={!!about.why} placeholder="這門課在講什麼、適合誰（不寫也可以）" />
      </Group>
    </>
  );
}

function Time() {
  const desk = useDesk();
  const { sp } = useTheme();
  const x = useCourse();
  const places = useOptions()?.locations ?? [];
  const enrolled = desk.course.use((c) => c.enrolled);
  const [starts, ends, where] = [useField("starts"), useField("ends"), useField("location")];
  const why = starts.why;
  const filmed = useDoc(lessonDay);
  // 打了字就找像的；沒打字列最常用的。
  const near = places.filter((p) => p !== x.location && (!x.location || p.includes(x.location))).slice(0, 8);
  return (
    <>
      <Group title="日期" say={x.starts ? [x.starts, x.ends].filter(Boolean).join(" ～ ").replaceAll("-", "/") : "還沒選"} bad={!!starts.error || !!ends.error}>
        <DateSelect label="哪一天" value={x.starts} onChange={(v) => desk.field("starts", v, x.ends && v && x.ends <= v ? { ends: null } : v ? {} : { ends: null })} clearable placeholder={filmed ? `${lessonDayText(filmed)}（影片的日期）` : undefined} hint={starts.error ?? why ?? (filmed ? "影片是這一天，發布時會自動當成課程日期。" : undefined)} disabled={!!why} />
        {filmed.endsWith("+") && !why ? (
          <View style={{ marginTop: -sp(8) }}>
            <Button variant="secondary" size="small" icon="ph-calendar-dots-fill" label={`把 ${lessonDayText(filmed.slice(0, 10))} 設成課程日期`} onPress={() => desk.field("starts", filmed.slice(0, 10), {})} />
          </View>
        ) : null}
        <DateSelect label="到哪一天（超過一天才填）" value={x.ends} onChange={(v) => desk.field("ends", v)} clearable min={x.starts ?? undefined} placeholder="只有一天" hint={ends.error} disabled={!!why || !x.starts} />
        {enrolled ? <Hint>已經有 {enrolled} 個人報名：改了日期或地點，發布後會通知他們。</Hint> : null}
      </Group>
      <Group title="地點" say={x.online ? "線上" : x.location || "還沒填"} bad={!!where.error}>
        <SwitchRow label="線上" sub="用網路上課，沒有地點" value={x.online} onChange={(online) => desk.field("online", online)} why={where.why} />
        {x.online ? null : (
          <>
            <Field label="在哪裡" value={x.location} onChange={(v) => desk.field("location", v)} max={LIMITS.location} error={where.error} disabled={!!where.why} clearable placeholder="例如：台北總部 5 樓" />
            {near.length && !where.why ? <Chips options={near.map((p) => ({ key: p, label: p }))} value={null} onChange={(p) => desk.field("location", p)} scroll /> : null}
            <SwitchRow label="網站上不顯示地點" value={x.noLocation} onChange={(v) => desk.field("noLocation", v)} disabled={!!where.why} />
          </>
        )}
      </Group>
    </>
  );
}

const SCOPE_SUB: Record<ViewScope, string> = {
  all: "沒登入也打得開",
  members: "登入的會員才打得開；找課裡每個人都看得到這門課",
  hglobal: "寰宇夥伴才打得開；找課裡每個人都看得到這門課",
  center: "有中心的會員才打得開；找課裡每個人都看得到這門課",
  link_login: "只有拿到網址、又有登入的人打得開；找課裡不會出現",
  link_guest: "拿到網址就打得開，不用登入；找課裡不會出現",
};
function Who() {
  const desk = useDesk();
  const x = useCourse();
  const ranks = useOptions()?.ranks ?? [];
  const [scope, rank, invite] = [useField("scope"), useField("minRank"), useField("inviteOnly")];
  const why = scope.why;
  const ranked = x.minRank !== "none";
  return (
    <>
      <Inherit />
      <SeriesDoor />
      <Group title="四種身分">
        <Kinds />
      </Group>
      <Group title="誰可以看" say={`${VIEW_SCOPE_LABEL[x.scope]}${ranked ? `・${ranks.find((r) => r.code === x.minRank)?.name ?? ""}以上` : ""}${x.inviteOnly ? "・指定邀請" : ""}`} bad={!!rank.error}>
        <Select label="誰可以看" value={x.scope} options={(Object.keys(VIEW_SCOPE_LABEL) as ViewScope[]).map((k) => ({ key: k, label: VIEW_SCOPE_LABEL[k], sub: SCOPE_SUB[k] }))} hint={why ?? SCOPE_SUB[x.scope]} disabled={!!why} onChange={(v) => desk.field("scope", v)} />
        <Select label="最低獎銜" value={ranked ? x.minRank : null} options={ranks.map((r) => ({ key: r.code, label: `${r.name}以上` }))} placeholder="不限" hint={rank.error ?? rank.why} disabled={!!rank.why} onChange={(v) => desk.field("minRank", v)} onClear={() => desk.field("minRank", "none")} />
        {ranked ? <SwitchRow label="會長不受獎銜限制" value={x.presidentOk} onChange={(v) => desk.field("presidentOk", v)} disabled={!!rank.why} /> : null}
        {x.kind === "list" ? null : (
          <SwitchRow label="指定邀請" sub="不看獎銜，要有邀請碼、或審核的人同意才能看" value={x.inviteOnly} onChange={(v) => desk.field("inviteOnly", v)} disabled={!!invite.why} />
        )}
      </Group>
      <Group title="附件給誰">
        <Downloads />
      </Group>
    </>
  );
}

function Look() {
  const desk = useDesk();
  const home = useMemo(() => courseHome(desk), [desk]);
  const x = useCourse();
  const days = useField("showDates");
  const series = useOptions()?.series.find((s) => s.id === x.series)?.pic ?? null;
  const { why } = useField("cover");
  const { why: notMe } = useField("blockPhotos");
  const noPhotos = notMe ?? (x.head !== "brands" && !x.blockPhotos ? "只有品牌館的品牌卡可以打開" : undefined);
  return (
    <>
      <Group title="封面和海報" say={x.edm || x.cover ? `${[x.cover ? "橫式" : "", x.edm ? "直式" : ""].filter(Boolean).join("、")}封面${x.posters.length ? `，另外 ${x.posters.length} 張海報` : ""}` : "還沒有放"}>
        <ArtField id={desk.id} place="cover" art={x} now={coursePic(x, series)} name={x.title} why={why} home={home} onChange={home.put} />
      </Group>
      <Group title="教材怎麼顯示">
        <View>
          <Check label="教材顯示日期" sub={days.why ?? "每一筆寫是哪一天的"} value={x.showDates} onChange={(v) => desk.field("showDates", v)} disabled={!!(days.why ?? why)} />
          <Check label="區塊可以放照片" sub={noPhotos ?? "打開並發布以後，每個區塊都能放活動照片和短片"} value={x.blockPhotos} onChange={(v) => desk.field("blockPhotos", v)} disabled={!!noPhotos} />
        </View>
      </Group>
    </>
  );
}
