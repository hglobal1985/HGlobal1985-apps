/** 進階：主辦單位、網址、上架下架封存、複製成下一梯、刪除。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Field, flashFail, flashText, SegmentTabs, SheetRow, Skeleton, SwitchRow, Text, undoBar, useSheetDismiss } from "@kit/ui";
import { DEPOT_NAME } from "@shared/depot.ts";
import type { DeleteImpact } from "@shared/studio-api.ts";
import { LIMITS } from "@shared/studio.ts";
import { useDesk, useDoc } from "./desk.ts";
import { CourseSyncs } from "./imports/course-syncs.tsx";
import { hostOptions, hostSay } from "./hosts.ts";
import { Many } from "./many.tsx";
import { Group, Hint, useOptions, useField } from "./parts.tsx";
import { OwnFiles } from "./own-files.tsx";
import { stale } from "./publish.ts";
import { UrlFields } from "./url-live.tsx";

const HQ = "寰宇總部";
export function CourseMore() {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  const units = useOptions()?.units ?? [];
  const { can } = desk.course.use();
  const [hosts, guidance, url, status] = [useField("hosts"), useField("guidance"), useField("url"), useField("status")];
  const [drop, setDrop] = useState(false);
  const why = hosts.why ?? (can.all ? undefined : "主辦單位是你的中心，要改請找總部");
  const live = x.status === "archived";
  return (
    <>
      <Group title="主辦和指導單位" say={x.hosts.map((h) => hostSay(units, h)).join("、") || "還沒選"} bad={!!hosts.error}>
        <Many title="主辦單位" why={why} hint={hosts.error} picked={x.hosts.map((h) => ({ key: h.unit ?? h.name, label: hostSay(units, h) }))} options={hostOptions(units)} onChange={(l) => desk.field("hosts", l.map((o) => x.hosts.find((h) => (h.unit ?? h.name) === o.key) ?? { unit: o.key, name: units.find((u) => u.id === o.key)?.name ?? o.label }))} />
        {can.all || x.guidance ? <SwitchRow label={`由${x.guidance || HQ}指導`} sub="報名由總部審核；網址不放在中心底下" value={!!x.guidance} onChange={(on) => desk.field("guidance", on ? HQ : "")} why={guidance.why ?? (can.all ? undefined : "只有總部可以改")} /> : null}
      </Group>
      <Group title="網址" say={x.url || "自動"} bad={!!url.error}>
        <UrlFields owner={can.owner} why={url.why} error={url.error} />
      </Group>
      <Group title="檔案放哪裡" say={x.inDepot ? `也放進${DEPOT_NAME}` : undefined}>
        <SwitchRow label={`也放進${DEPOT_NAME}`} sub={`同一批檔案多一個入口：會員在「找課 › ${DEPOT_NAME}」也會看到「${x.title.trim() || "這張卡的名稱"}」這個資料夾，不用先知道是哪一張卡。檔案只有一份，不多佔空間；誰打得開跟著這張卡`} value={x.inDepot} onChange={(v) => desk.field("inDepot", v)} why={desk.whyCourse("inDepot")} />
        <OwnFiles />
      </Group>
      <Group title="在系列裡怎麼列" say={x.seriesHidden ? "在系列頁藏起來" : x.sheetStrip || undefined}>
        <Field label="系列清單上要去掉的字" value={x.sheetStrip} onChange={(v) => desk.field("sheetStrip", v)} max={LIMITS.strip} placeholder="例如：寰宇、直播回放" hint="好幾個用「、」分開；只影響系列頁那張清單怎麼寫" disabled={!!status.why && !can.course} />
        {can.owner && x.series ? <SwitchRow label="在系列頁藏起來" sub="有網址的人還是看得到" value={x.seriesHidden} onChange={(v) => desk.field("seriesHidden", v)} /> : null}
      </Group>
      <Group title="上架狀態" hint={status.error} say={live ? "已經封存" : x.status === "draft" ? "下架" : "上架"} bad={!!status.error}>
        {live ? (
          <Hint>已經封存：網站上看不到，名單和紀錄都還在。</Hint>
        ) : (
          <SegmentTabs options={[{ key: "published", label: "上架" }, { key: "draft", label: "下架" }]} value={x.status === "draft" ? "draft" : "published"} onChange={(k) => (can.course ? desk.field("status", k as "published" | "draft") : undefined)} />
        )}
        {live ? (
          <SheetRow icon="ph-arrow-counter-clockwise-bold" title="重新上架" why={can.restore ? undefined : "只有總部、會長和音控可以"} onPress={() => desk.field("status", "published")} />
        ) : desk.fresh ? null : (
          <SheetRow icon="ph-archive-bold" title="封存" subtitle="網站上看不到，報名名單和紀錄都留著，之後可以重新上架" why={can.remove ? undefined : "你沒有把這張卡封存的權限"} onPress={() => desk.field("status", "archived")} />
        )}
      </Group>
      {desk.fresh ? null : (
        <Group title="匯入、複製、刪除">
          <View>
            <CourseSyncs />
            <SheetRow icon="ph-copy-bold" title="複製成新的一張" subtitle="開下一梯：設定照舊，日期和教材是空的" why={can.course ? undefined : "你沒有新增課程的權限"} onPress={() => go(`/studio/new?copy=${desk.id}`)} />
            <SheetRow icon="ph-trash-bold" title="刪除這張卡" danger why={can.remove ? undefined : "你沒有刪除這張卡的權限"} onPress={() => setDrop(true)} />
          </View>
        </Group>
      )}
      {drop ? <DropSheet id={desk.id} title={x.title} onClose={() => setDrop(false)} /> : null}
    </>
  );
}

/** 刪之前先看會影響什麼；進回收桶 30 天，隨時可以救回來。 */
function DropSheet({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const { data, fail } = useApi<DeleteImpact>(`/studio/courses/${id}/impact`, { fresh: 0 });
  const n = data ? data.ok + data.pending : 0;
  const lines = data
    ? [n ? `已經有 ${n} 個人報名${data.pending ? `（${data.pending} 個還在審核）` : ""}` : "", data.lessons ? `裡面有 ${data.lessons} 筆教材` : "", data.comments ? `${data.comments} 則留言會一起收起來` : "", ...data.usedBy.map((u) => `《${u.title}》有連到這裡的區塊，會變成空的`)].filter(Boolean)
    : [];
  return (
    <BottomSheet title="刪除這張卡" subtitle={title} closeLabel={false} onClose={onClose}>
      {data ? (
        <>
          {lines.map((t) => (
            <Text key={t}>・{t}</Text>
          ))}
          {n ? <Hint>有人報名的課不能刪除，請改用「封存」：網站上看不到，名單和紀錄都留著。</Hint> : <Hint>刪除後放在回收桶 30 天，這段時間都可以救回來。</Hint>}
          <Buttons id={id} blocked={n > 0} />
        </>
      ) : fail ? (
        <Hint>{errorText(fail)}</Hint>
      ) : (
        <Skeleton height={80} />
      )}
    </BottomSheet>
  );
}
function Buttons({ id, blocked }: { id: string; blocked: boolean }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [busy, setBusy] = useState(false);
  const drop = async () => {
    setBusy(true);
    try {
      const r = await api<{ undo: { id: string; label: string } }>("DELETE", `/studio/courses/${id}`);
      desk.drop();
      stale(id);
      close(() => {
        go("/find", "back");
        undoBar(r.undo, () => stale(id));
      });
    } catch (e) {
      flashFail(e);
      setBusy(false);
    }
  };
  return (
    <View style={{ flexDirection: "row", gap: sp(10) }}>
      <View style={{ flex: 1 }}>
        <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
      </View>
      <View style={{ flex: 1 }}>
        {blocked ? (
          <Button
            fullWidth
            label="改成封存"
            onPress={() => {
              desk.field("status", "archived");
              close(() => flashText("按「發布」就封存好了", "plain"));
            }}
          />
        ) : (
          <Button fullWidth variant="dangerSolid" label="刪除" loading={busy} onPress={() => void drop()} />
        )}
      </View>
    </View>
  );
}
