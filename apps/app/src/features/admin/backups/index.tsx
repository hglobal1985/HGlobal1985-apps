/** 備份與還原：上次什麼時候備份、有哪幾份、每月演練、放回去過的。點一份進去看內容、和現在比、放回去。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, flashText, Fold, Icon, ListRow, Pill, Section, SkeletonRows, Spinner, Text } from "@kit/ui";
import { type BackupRow, type BackupsPage, KEEP, type MembersBackup, type RestoreRow, SCRUB_DAYS } from "@shared/backup.ts";
import type { Light } from "@shared/ops.ts";
import { sizeText } from "@shared/text.ts";
import { agoText, whenText } from "@shared/time.ts";
import { Lamp } from "../parts/lamp.tsx";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";
import { backupName, BACKUPS, clockText, num } from "./part.ts";

/** 先列出最近幾份，其他的按一下再看。 */
const FEW = 10;
const KEEP_AS: Partial<Record<NonNullable<BackupRow["keep"]>, string>> = { week: "每週一份", month: "每月一份" };

export default function Backups() {
  const { data, fail, loading, reload } = useApi<BackupsPage>(BACKUPS, { fresh: 0, poll: 20 });
  return (
    <AdminScreen code="backups" onRefresh={reload}>
      {!data ? (
        loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <Cols
          left={
            <>
              <Now p={data} reload={reload} />
              <Days list={data.list} />
            </>
          }
          right={
            <>
              <Members m={data.members} />
              <Drill list={data.drills} busy={!!data.doing} reload={reload} />
              <Done list={data.restores} />
              <Without />
            </>
          }
        />
      )}
    </AdminScreen>
  );
}
/** 按下去開始做一件事；做到哪裡，畫面每 20 秒自己更新。 */
function useStart(path: string, say: string, reload: () => void) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      await api("POST", path);
      flashText(say);
      reload();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return { busy, start: () => void start() };
}
function Now({ p, reload }: { p: BackupsPage; reload: () => void }) {
  const { c, sz, sp } = useTheme();
  const { busy, start } = useStart(BACKUPS, "開始備份了，大約一分鐘", reload);
  const last = p.list.find((x) => x.doneAt && x.keep !== "before");
  const hours = last ? (Date.now() - Date.parse(last.doneAt!)) / 3600_000 : Infinity;
  const [bg, ink] = hours <= 27 ? [c.successSoft, c.success] : last ? [c.dangerSoft, c.danger] : [c.warningSoft, c.warning];
  return (
    <Card gap={12}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        <View style={{ width: sz(56), height: sz(56), borderRadius: 20, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
          <Icon name={hours <= 27 ? "ph-shield-check-fill" : "ph-warning-fill"} size={32} color={ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="title">{last ? `${agoText(last.doneAt)}備份好了` : "還沒有備份"}</Text>
          <Text variant="callout" tone="muted">
            {last ? `${last.tables} 種資料・${num(last.rows)} 筆・${sizeText(last.bytes)}` : "明天凌晨會做第一次，也可以現在就做"}
          </Text>
        </View>
      </View>
      {p.doing ? (
        <View aria-live="polite" style={{ flexDirection: "row", alignItems: "center", gap: sp(10), backgroundColor: c.accentSoft, borderRadius: 14, padding: sp(12) }}>
          <Spinner color={c.accentText} />
          <Text variant="callout" style={{ flex: 1 }}>
            {p.doing}
          </Text>
        </View>
      ) : (
        <Button fullWidth variant="secondary" icon="ph-database-fill" loading={busy} label="現在備份一次" onPress={start} />
      )}
      <Text variant="caption" tone="muted">
        每天凌晨自動備份。留最近 {KEEP.days} 天、{KEEP.weeks} 個星期、{KEEP.months} 個月，過期的自己清掉。
      </Text>
      <Text variant="caption" tone="muted">
        有人刪除帳號，滿 {SCRUB_DAYS} 天後舊備份裡也會自動拿掉他。{p.scrub ? `上一次：${agoText(p.scrub.at)}，${p.scrub.note}。` : ""}
      </Text>
    </Card>
  );
}
function Days({ list }: { list: BackupRow[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, FEW);
  if (!list.length) return null;
  return (
    <Section title="每一天的備份" count={list.length} look="plain">
      <Card gap={0}>
        {shown.map((x, i) => (
          <ListRow
            key={x.id}
            line={i < shown.length - 1}
            icon={x.keep === "before" ? "ph-arrow-counter-clockwise-bold" : "ph-database-fill"}
            title={backupName(x.id, x.at)}
            subtitle={x.doneAt ? `${x.keep === "before" ? whenText(x.at) : clockText(x.at)}・${num(x.rows)} 筆・${sizeText(x.bytes)}` : x.note}
            right={x.keep && KEEP_AS[x.keep] ? <Pill label={KEEP_AS[x.keep]!} /> : undefined}
            href={x.doneAt ? `${BACKUPS}/${x.id}` : undefined}
          />
        ))}
      </Card>
      {list.length > FEW ? <Button variant="ghost" fullWidth label={all ? "收起來" : `看全部 ${list.length} 份`} onPress={() => setAll(!all)} /> : null}
    </Section>
  );
}
const light = (r: RestoreRow | undefined): Light => (!r || r.ok === null ? "unknown" : r.ok ? "ok" : "bad");
function Drill({ list, busy: doing, reload }: { list: RestoreRow[]; busy: boolean; reload: () => void }) {
  const { sp } = useTheme();
  const { busy, start } = useStart(`${BACKUPS}/drill`, "開始演練了，做完會通知你", reload);
  const last = list.find((r) => r.doneAt);
  const old = list.filter((r) => r.doneAt && r !== last);
  return (
    <Section title="每月還原演練" look="plain">
      <Card gap={12}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
          <Lamp state={light(last)} size={18} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text bold>{last ? `${agoText(last.doneAt)}${last.ok ? "成功" : "沒有成功"}` : "還沒有演練過"}</Text>
            <Text variant="callout" tone={last && !last.ok ? "danger" : "muted"}>
              {last ? last.note : "每個月 1 日會自動做一次"}
            </Text>
          </View>
        </View>
        <Button fullWidth variant="secondary" icon="ph-arrow-counter-clockwise-bold" loading={busy} disabled={doing} label="現在演練一次" onPress={start} />
        <Text variant="caption" tone="muted">
          每個月 1 日拿最新的備份，在另一個地方真的還原一次、每一筆都核對，不會動到現在的資料。成功或失敗都會通知你。
        </Text>
      </Card>
      {old.length ? (
        <Fold title="之前的演練" count={old.length}>
          {old.map((r, i) => (
            <ListRow key={r.id} dense line={i < old.length - 1} leading={<Lamp state={light(r)} />} title={whenText(r.at)} subtitle={r.note} />
          ))}
        </Fold>
      ) : null}
    </Section>
  );
}
/** 會員中心自己備份自己的：這裡只看得到最後一次好不好，不能從這裡放回去。 */
function Members({ m }: { m: MembersBackup | null }) {
  const last = m?.last;
  const late = !last?.doneAt || Date.now() - Date.parse(last.doneAt) > 27 * 3600_000;
  return (
    <Section title="會員資料的備份" look="plain">
      <Card gap={0}>
        <ListRow
          line={!!m?.drill}
          leading={<Lamp state={!m ? "unknown" : !last || m.bad || late ? (last || m.bad ? "bad" : "unknown") : "ok"} />}
          title={!m ? "會員中心現在沒有回答" : last ? `${agoText(last.doneAt)}備份好了` : "還沒有備份過"}
          subtitle={!m ? "等一下再看一次" : last ? `${last.tables} 種資料・${num(last.rows)} 筆・${sizeText(last.bytes)}` : "明天凌晨會做第一次"}
          note={m?.bad ? `今天還沒有做成：${m.bad}` : undefined}
        />
        {m?.drill ? <ListRow leading={<Lamp state={m.drill.ok ? "ok" : "bad"} />} title={`${agoText(m.drill.at)}演練還原${m.drill.ok ? "成功" : "沒有成功"}`} subtitle={m.drill.note} /> : null}
      </Card>
    </Section>
  );
}
function Done({ list }: { list: RestoreRow[] }) {
  if (!list.length) return null;
  return (
    <Section title="放回去過的" look="plain">
      <Card gap={0}>
        {list.map((r, i) => (
          <ListRow key={r.id} line={i < list.length - 1} leading={<Lamp state={light(r)} />} title={r.note || "還在做"} titleLines={4} note={[whenText(r.at), r.by, `用${backupName(r.backup, r.at)}那一份`].filter(Boolean).join("・")} />
        ))}
      </Card>
    </Section>
  );
}
function Without() {
  return (
    <Fold title="備份裡沒有什麼" sub="這幾樣在別的地方">
      <Text variant="callout" tone="muted">
        照片、影片、檔案本身：放在雲端的檔案桶和影片服務，備份裡只有「是哪一個檔案」。從後台刪掉的照片和檔案，30 天內都還在回收桶。
      </Text>
      <Text variant="callout" tone="muted">
        聊天室裡的每一句話：每個聊天室自己另外備份。
      </Text>
      <Text variant="callout" tone="muted">
        會員資料（獎銜、中心、電話）：會員中心每天自己備份，上面看得到最後一次好不好；要放回去請跟開發的 AI 說。
      </Text>
    </Fold>
  );
}
