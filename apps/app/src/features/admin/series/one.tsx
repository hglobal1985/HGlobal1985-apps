/** 一個系列：名稱、封面、清單長相、主辦單位、網址（按「發布」才生效）；裡面的卡排順序、整個系列一次套用、帶報名名單。 */
import { useEffect, useMemo, useRef, useState } from "react";
import { api, refresh, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { Button, ErrorView, Field, flashFail, FormBlock, lazyPart, ListRow, SegmentTabs, Select, SkeletonRows, SpecialRules, SwitchRow, Text, undoBar, type UndoInfo, UrlBox } from "@kit/ui";
import { seriesSpecials } from "@shared/special.ts";
import type { SeriesDoc, SeriesEdit } from "@shared/studio-api.ts";
import { outerOf } from "@shared/where.ts";
import { ArtField } from "../../studio/art.tsx";
import type { Art } from "../../studio/art-list.ts";
import { seriesHome } from "../../studio/art-send.ts";
import { hostOptions } from "../../studio/hosts.ts";
import { useOptions } from "../../studio/parts.tsx";
import { coursePic } from "../../studio/pics.ts";
import { SlugBox, useSlugWhy } from "../../studio/slug-box.tsx";
import { useAdminParams } from "../pages";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";
import { useDraft } from "../setting/draft.ts";
import { SaveBar } from "../setting/save-bar.tsx";
import { Cards } from "./cards.tsx";
import { Rules } from "./rules.tsx";
import { HEADS, HQ, LIST, ORDERS, ROW_SAYS, URLS } from "./part.ts";

const ApplySheet = lazyPart(() => import("./apply-sheet"));
const RosterSheet = lazyPart(() => import("./roster-sheet"));
type Got = { series: SeriesEdit; undo: UndoInfo | null };

export default function SeriesOne() {
  const { id = "" } = useAdminParams<{ id: string }>();
  const path = `${LIST}/${encodeURIComponent(id)}`;
  const { data, fail, loading, reload } = useApi<SeriesEdit>(path, { fresh: 0 });
  const from = useMemo(() => data && { value: data.doc, ver: data.ver }, [data]);
  const d = useDraft<SeriesDoc, string>({
    path,
    from,
    send: async (change, ver) => {
      const r = await api<Got>("PUT", path, { change, ver });
      void refresh(LIST, "/find", "/series", "/studio/options");
      return { ver: r.series.ver, undo: r.undo };
    },
  });
  const v = d.value;
  const set = (patch: Partial<SeriesDoc>) => d.set((old) => ({ ...old, ...patch }));
  const art = (make: (a: Art) => Art) => d.set((old) => ({ ...old, ...make(old) }));
  const why = v && !v.name.trim() ? "系列名稱不可以空白" : undefined;
  return (
    <AdminScreen
      title={data ? data.doc.shown || data.doc.name : "系列"}
      sub={data ? `${data.courses.length} 張卡・${HEADS[data.head]}` : undefined}
      up="/admin/series"
      onRefresh={reload}
      footer={d.dirty ? <SaveBar dirty saving={d.saving} error={d.error} save={d.save} drop={d.drop} why={why} /> : undefined}
    >
      {v && data ? (
        <>
          <SpecialRules rules={seriesSpecials({ host: v.host?.name, guidance: v.guidance })} />
          <Cols left={<Look id={id} v={v} set={set} art={art} data={data} />} right={<Inside v={v} set={set} data={data} path={path} />} />
        </>
      ) : loading ? (
        <SkeletonRows picture />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
    </AdminScreen>
  );
}
type Part = { v: SeriesDoc; set: (patch: Partial<SeriesDoc>) => void; data: SeriesEdit };
function Look({ id, v, set, art, data }: Part & { id: string; art: (make: (a: Art) => Art) => void }) {
  // 離開這一頁以後才傳好的海報，直接存到系列上。
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const home = seriesHome(id, () => live.current, art);
  const units = useOptions()?.units ?? [];
  const kept = v.name === "未分類";
  const bad = useSlugWhy({ kind: "series", id, slug: v.slug, was: data.doc.slug });
  return (
    <>
      <FormBlock title="名稱" say={v.shown || v.name}>
        <Field label="系列名稱" value={v.name} onChange={(name) => set({ name })} max={60} disabled={kept} hint={kept ? "放還沒歸類的卡用的，不能改名。" : undefined} />
        <Field label="前台顯示的名稱" value={v.shown} onChange={(shown) => set({ shown })} max={60} placeholder={v.name} hint="空白＝用上面的名稱。" />
        <UrlBox line path={v.slug ? `/${v.slug}` : data.path} live={v.slug === data.doc.slug} bad={bad || undefined} />
      </FormBlock>
      <FormBlock title="封面" say={v.edm || v.cover ? "已經放了" : "還沒有"} hint="找課頁的大卡、系列頁最上面，還有裡面沒有自己封面的卡，都用這一張。">
        <ArtField id={id} place="series" art={v} now={coursePic(v, null)} name={v.shown || v.name} none="還沒有封面：找課頁會借用最新那一堂的封面。" home={home} onChange={home.put} />
      </FormBlock>
      <FormBlock title="主辦單位" say={[v.host?.name || "不固定，每一張卡自己填", v.guidance ? `${v.guidance}指導` : ""].filter(Boolean).join("，")}>
        <Select
          label="整個系列都由誰主辦"
          value={v.host?.unit ?? null}
          placeholder={v.host?.name || "不固定，每一張卡自己填"}
          options={hostOptions(units)}
          folds
          onChange={(unit) => set({ host: { unit, name: units.find((u) => u.id === unit)?.name ?? "" } })}
          onClear={() => set({ host: null })}
          hint={v.host && outerOf(v.host.name) === v.host.name ? `整個系列都是「${v.host.name}」；每張卡在「進階」自己選是哪一個中心。` : "選了以後，裡面打勾「繼承」的卡（新的、舊的）都改成這個單位主辦。"}
        />
        <SwitchRow label={`由${HQ}指導`} sub="打開以後，裡面打勾「繼承」的卡都加上；報名由總部審核" value={!!v.guidance} onChange={(on) => set({ guidance: on ? HQ : "" })} />
      </FormBlock>
      <FormBlock title="短網址" say={v.slug ? `/${v.slug}` : "還沒有"}>
        <Field value={v.slug} onChange={(slug) => set({ slug: slug.trim() })} max={30} placeholder="英文、數字、-，例如 U40" hint={v.slug ? "改了以後，舊的還是打得開。" : "給一個好記的名稱，分享出去的網址會變短。"} />
        <SlugBox kind="series" id={id} slug={v.slug} was={data.doc.slug} plain={data.path} when="發布" say={`裡面的卡接在後面，例如 /${v.slug}/1`} />
        <Text variant="callout" bold>
          裡面每一張卡的網址怎麼編
        </Text>
        <SegmentTabs options={URLS} value={v.urlMode} onChange={(urlMode) => set({ urlMode })} />
        <Text variant="caption" tone="muted">
          換一種編法會全部重編；分享出去的舊網址照樣打得開。
        </Text>
      </FormBlock>
    </>
  );
}
function Inside({ v, set, data, path }: Part & { path: string }) {
  const [open, setOpen] = useState<"apply" | "roster" | null>(null);
  const ask = data.courses.some((x) => x.enrolled);
  const gone = async () => {
    try {
      const { undo } = await api<{ undo: UndoInfo }>("DELETE", path);
      const fresh = () => refresh(LIST, "/find", "/studio/options");
      void fresh();
      go("/admin/series", "back");
      undoBar(undo, fresh);
    } catch (e) {
      flashFail(e);
    }
  };
  return (
    <>
      <FormBlock title="系列頁的清單" say={[ROW_SAYS, ORDERS].map((o, i) => o.find((x) => x.key === [v.sheetTitle, v.sheetOrder][i])?.label).filter(Boolean).join("，")}>
        <Text variant="callout" bold>
          每一列寫什麼
        </Text>
        <SegmentTabs options={ROW_SAYS} value={v.sheetTitle} onChange={(sheetTitle) => set({ sheetTitle })} perRow={3} />
        <Text variant="callout" bold>
          順序
        </Text>
        <SegmentTabs options={ORDERS} value={v.sheetOrder} onChange={(sheetOrder) => set({ sheetOrder })} />
        <Field label="課名裡要去掉的字" value={v.sheetStrip} onChange={(sheetStrip) => set({ sheetStrip })} max={100} placeholder="例如：寰宇、直播回放" hint="每一列都一樣的字拿掉，清單比較好讀。好幾個用「、」分開。" />
        <SwitchRow label="出現在找課頁" sub="關掉以後，要有網址、或是搜尋才找得到" value={v.showInAll} onChange={(showInAll) => set({ showInAll })} />
      </FormBlock>
      {data.doc.name === "未分類" ? null : <Rules rules={v.rules} set={(rules) => set({ rules })} path={path} n={data.courses.filter((x) => x.inherit).length} />}
      <Cards data={data} path={path} />
      <FormBlock title="整個系列一起做">
        <ListRow icon="ph-copy" title="照一張卡的設定，套用到其他卡" subtitle="先看會改哪些，再決定要不要套用" onPress={() => setOpen("apply")} />
        <ListRow icon="ph-users-three" title="把報名名單帶到其他課" subtitle={ask ? "已經開通的學員，直接加進你選的課" : "還沒有人報名這個系列的課"} onPress={ask ? () => setOpen("roster") : undefined} />
        <ListRow icon="ph-plus-circle" title="在這個系列新增一張卡" subtitle="系列的設定會自動帶好" href={`/studio/new?series=${encodeURIComponent(data.id)}`} />
      </FormBlock>
      {data.doc.name === "未分類" ? null : <Button variant="danger" icon="trash-outline" label={data.courses.length ? "刪除系列（裡面的卡移到未分類）" : "刪除系列"} onPress={() => void gone()} />}
      {open === "apply" ? <ApplySheet data={data} path={path} onClose={() => setOpen(null)} /> : null}
      {open === "roster" ? <RosterSheet data={data} path={path} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
