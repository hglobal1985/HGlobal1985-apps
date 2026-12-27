/** 進階：主辦單位、網址、上架下架封存、複製成下一梯、刪除。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Field, flashText, SegmentTabs, SheetRow, Skeleton, SwitchRow, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { DeleteImpact } from "@shared/studio-api.ts";
import { LIMITS } from "@shared/studio.ts";
import { useField } from "./course-form.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { CourseSyncs } from "./imports/course-syncs.tsx";
import { Many } from "./many.tsx";
import { Group, Hint, useOptions } from "./parts.tsx";
import { OwnFiles } from "./own-files.tsx";
import { stale } from "./publish.ts";
import { UrlLive } from "./url-live.tsx";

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
      <Many title="主辦單位" why={why} hint={hosts.error} picked={x.hosts.map((h) => ({ key: h.unit ?? h.name, label: h.name }))} options={units.map((u) => ({ key: u.id, label: u.name }))} onChange={(l) => desk.field("hosts", l.map((o) => x.hosts.find((h) => (h.unit ?? h.name) === o.key) ?? { unit: o.key, name: o.label }))} />
      {can.all || x.guidance ? <SwitchRow label={`由${x.guidance || HQ}指導`} sub="報名由總部審核；網址不放在中心底下" value={!!x.guidance} onChange={(on) => desk.field("guidance", on ? HQ : "")} why={guidance.why ?? (can.all ? undefined : "只有總部可以改")} /> : null}
      <Group title="網址" hint={url.why}>
        {can.owner ? <Field value={x.url} onChange={(v) => desk.field("url", v.trim().toLowerCase())} max={60} error={url.error} placeholder="網址最後一段，空白＝自動" hint="改了以後，舊網址照樣打得開" /> : null}
        <UrlLive />
      </Group>
      <SwitchRow label="也放進課程檔案下載" sub="檔案下載專區會多一個和這張卡同名的資料夾，裡面是這張卡全部的檔案；誰打得開照這張卡的設定，這裡改了那裡跟著變" value={x.inDepot} onChange={(v) => desk.field("inDepot", v)} why={desk.whyCourse("inDepot")} />
      <OwnFiles />
      <Field label="系列清單上要去掉的字" value={x.sheetStrip} onChange={(v) => desk.field("sheetStrip", v)} max={LIMITS.strip} placeholder="例如：寰宇、直播回放" hint="好幾個用「、」分開；只影響系列頁那張清單怎麼寫" disabled={!!status.why && !can.course} />
      {can.owner && x.series ? <SwitchRow label="在系列頁藏起來" sub="有網址的人還是看得到" value={x.seriesHidden} onChange={(v) => desk.field("seriesHidden", v)} /> : null}
      <Group title="上架狀態" hint={status.error}>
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
        <View>
          <CourseSyncs />
          <SheetRow icon="ph-copy-bold" title="複製成新的一張" subtitle="開下一梯：設定照舊，日期和教材是空的" why={can.course ? undefined : "你沒有新增課程的權限"} onPress={() => go(`/studio/new?copy=${desk.id}`)} />
          <SheetRow icon="ph-trash-bold" title="刪除這張卡" danger why={can.remove ? undefined : "你沒有刪除這張卡的權限"} onPress={() => setDrop(true)} />
        </View>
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
      flashText(errorText(e), "bad");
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
