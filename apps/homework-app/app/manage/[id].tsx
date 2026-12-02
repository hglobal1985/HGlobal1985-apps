import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { DEFAULT_KINDS, GROUP_MODES, KINDS, MODES, type GroupMode, type ActivitySettings, type ActivityView, type ItemCard, type ItemMode, type Kind, type LessonView } from "@homework/contract";
import { api, API_BASE } from "@/api/client";
import { accessToken } from "@/central/auth";
import { ThemePicker } from "@/farm/theme-picker";
import { useApplyTheme } from "@/farm/themes";
import { itemRule } from "@/features/items";
import { PERIOD_UNITS, type PeriodUnit } from "@homework/contract";
import { courseLabel, joinText, shareLink } from "@/features/share";
import { RewardChips, RewardEditor, rewardBody, toRewardDraft, type RewardDraft } from "@/features/reward";
import { DateSelect } from "@/ui/date-select";
import { Select } from "@/ui/select";
import { dateOnly, dueText, isoToTwInput, mb, parseTw } from "@/format";
import { useData, useSession } from "@/state/session";
import { Btn, Card, Chip, confirmSheet, Field, flash, flashError, Loading, Note, Screen, Section, Seg, Sheet, T, Toggle } from "@/kit";

/** 管理：作業設定、每一堂與作業項目、加入連結、檔案保存。只有助教。 */
export default function Manage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error, reload } = useData<ActivityView>(`/activities/${id}`);
  const storage = useData<{ files: number; bytes: number }>(`/activities/${id}/storage`);
  const [lessonEdit, setLessonEdit] = useState<LessonView | "new" | null>(null);
  const [itemEdit, setItemEdit] = useState<{ lessonId: string; item: ItemCard | null } | null>(null);
  const { me } = useSession();
  const centers = useData<{ centers: string[] }>("/centers");
  const [retention, setRetention] = useState("");
  const [name, setName] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  useApplyTheme(v?.activity.theme);
  const [cap, setCap] = useState("");
  const [pw, setPw] = useState("");
  useEffect(() => setPw(v?.activity.joinPassword ?? ""), [v?.activity.joinPassword]);
  useEffect(() => setCap(v?.activity.groupCap ? String(v.activity.groupCap) : ""), [v?.activity.groupCap]);
  useEffect(() => {
    setName(v?.activity.title ?? "");
    setStartsOn(v?.activity.startsOn ?? "");
    setEndsOn(v?.activity.endsOn ?? "");
  }, [v?.activity.title, v?.activity.startsOn, v?.activity.endsOn]);
  useEffect(() => setRetention(dateOnly(v?.activity.retentionUntil ?? null)), [v?.activity.retentionUntil]);
  if (!v) return <Screen title="設定">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  if (v.role === "student") return <Screen title="設定"><Note tone="bad">只有助教可以設定</Note></Screen>;
  const a = v.activity;
  const patch = async (body: Partial<Record<keyof ActivitySettings, unknown>>, msg = "已儲存") => {
    try {
      await api("PATCH", `/activities/${id}`, body);
      flash(msg);
      await reload();
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <Screen title={`設定・${a.title}`}>
      <Section title="課程名稱與日期" />
      <Card>
        <Field label="課程名稱" value={name} onChangeText={setName} maxLength={60} />
        <Select
          label="主辦單位（會員中心的地區教育中心）"
          value={a.host ?? ""}
          options={[{ key: "", label: "不指定" }, ...(centers.data?.centers ?? []).map((x) => ({ key: x, label: x }))]}
          placeholder={centers.data ? "不指定" : "讀取中…"}
          onChange={(h) => void patch({ host: h }, "已更新主辦單位")}
        />
        <DateSelect label="開始日期" value={startsOn} onChange={setStartsOn} />
        <DateSelect label="結束日期" value={endsOn} onChange={setEndsOn} defaultValue={startsOn} />
        <Btn small flex={false} label="儲存名稱與日期" disabled={!name.trim() || (name.trim() === a.title && startsOn === (a.startsOn ?? "") && endsOn === (a.endsOn ?? ""))} onPress={() => patch({ title: name.trim(), startsOn, endsOn })} />
        <T tiny muted>分享連結上的課程名稱與日期會跟著更新。</T>
      </Card>

      {me?.superAdmin ? (
        <Btn
          flex={false}
          kind="grey"
          icon="copy-outline"
          label="複製這門課程（含所有作業設定）"
          onPress={async () => {
            if (!(await confirmSheet("複製這門課程？", "會複製課程設定、日期、每一堂與所有作業項目、小組名稱；不會複製成員、繳交與分數。新課程是草稿，編號與加入連結是新的。", "複製"))) return;
            try {
              const r = await api<{ id: string }>("POST", `/activities/${id}/duplicate`);
              flash("已複製", "已建立新課程（草稿）");
              router.push(`/manage/${r.id}`);
            } catch (e) {
              flashError(e);
            }
          }}
        />
      ) : null}
      <Section title="週期顯示單位" />
      <Card>
        <Seg items={PERIOD_UNITS.map((u): [PeriodUnit, string] => [u, u])} value={a.periodUnit} onChange={(u) => void patch({ periodUnit: u }, `已改成「第一${u}」`)} />
        <T tiny muted>選好後，這門課程所有沒有自己取名的每一堂，名稱會立刻統一變成「第一{a.periodUnit}」「第二{a.periodUnit}」…；自己取過名字的不會被改。</T>
      </Card>

      <Section title="狀態" />
      <Card>
        <Seg items={[["draft", "草稿"], ["open", "開放中"], ["closed", "已結束"]]} value={a.status} onChange={async (s) => {
          if (s === "open" && a.status === "draft" && !(await confirmSheet("開放給學員？", "已加入的學員會收到通知，可以開始交作業。", "開放"))) return;
          await patch({ status: s }, s === "open" ? "已開放" : "已儲存");
        }} />
        <T tiny muted>草稿只有班主任、助教看得到；已結束就不能再交。</T>
      </Card>

      <Section title="學員加入" />
      <Card>
        <T small muted>學員點這個連結登入，就會直接加入這份作業（不用核准）；連結永遠有效，不會過期。</T>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn small label="分享加入連結" onPress={() => shareLink(`/join/${a.joinCode}`, joinText("學員", courseLabel(a)))} />
        </View>
        <T small bold>課程密碼（從課程清單加入用）</T>
        <T tiny muted>所有登入的人都看得到這門課程；想從清單加入的人要輸入這組密碼（3～12 位數字）。已加入的學員也看得到密碼。空白＝不開放從清單加入，只能用上面的連結。</T>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}><Field label="密碼" value={pw} onChangeText={(t) => setPw(t.replace(/\D/g, "").slice(0, 12))} keyboardType="numeric" placeholder="例如 2468" maxLength={12} /></View>
          <Btn small flex={false} label="儲存" disabled={pw === (a.joinPassword ?? "") || (pw !== "" && pw.length < 3)} onPress={() => patch({ joinPassword: pw }, pw ? "已設定課程密碼" : "已取消課程密碼")} />
        </View>
        {pw !== "" && pw.length < 3 ? <T tiny muted>密碼要 3～12 位數字</T> : null}
        <Btn small flex={false} kind="grey" label="分組與名單" onPress={() => router.push(`/groups/${id}`)} />
      </Card>

      <Section title="作業項目" right={<Btn small flex={false} label={`＋新增一${a.periodUnit}`} onPress={() => setLessonEdit("new")} />} />
      {v.lessons.map((l) => (
        <Card key={l.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <T bold>{l.title}</T>
              <T tiny muted>截止 {dueText(l.dueAt)}</T>
            </View>
            <Btn small flex={false} kind="grey" label="編輯" onPress={() => setLessonEdit(l)} />
          </View>
          {l.items.map((i, k) => (
            <View key={i.id} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderTopWidth: 1, borderTopColor: "rgba(127,127,127,0.2)", paddingTop: 8 }}>
              <View style={{ flex: 1 }}>
                <T small bold>{i.name}</T>
                <T tiny muted>{MODES[i.mode]}・{itemRule(i)}</T>
                <RewardChips reward={i.reward} />
              </View>
              <Btn small flex={false} kind="grey" label="↑" disabled={k === 0} onPress={async () => { await api("POST", `/items/${i.id}/move`, { dir: -1 }); await reload(); }} />
              <Btn small flex={false} kind="grey" label="編輯" onPress={() => setItemEdit({ lessonId: l.id, item: i })} />
            </View>
          ))}
          <Btn small flex={false} kind="soft" icon="add" label="新增作業項目" onPress={() => setItemEdit({ lessonId: l.id, item: null })} />
        </Card>
      ))}

      <Section title="截止與提醒" />
      <Card>
        <Toggle label="截止後開放補交" note="補交的作業會標示「逾期」；每個項目也可以單獨設定" value={a.lateAllowed} onChange={(x) => patch({ lateAllowed: x })} />
        <Toggle label="自動提醒沒交的人" note="截止前 3 天、1 天各推一次" value={a.autoRemind} onChange={(x) => patch({ autoRemind: x })} />
        <Toggle label="同組組員互看時看得到分數" value={a.peersSeeScores} onChange={(x) => patch({ peersSeeScores: x })} />
      </Card>

      <Section title="佈景主題" />
      <ThemePicker value={a.theme} onPick={(t) => patch({ theme: t }, "已換佈景主題")} />

      <Section title="分組方式與小屋" />
      <Card>
        <Seg<GroupMode> items={(Object.keys(GROUP_MODES) as GroupMode[]).map((k) => [k, GROUP_MODES[k]])} value={a.groupMode} onChange={(m) => patch({ groupMode: m })} />
        <T tiny muted>{a.groupMode === "self" ? "學員自己在「選小屋」挑一間還有床位的小屋，選了不能自己換。" : a.groupMode === "leader" ? "班主任先建好小屋並邀請屋長（組長），再由屋長邀請組員。" : "由班主任在分組頁把學員放進小屋。"}</T>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}>
            <Field label="每間小屋床位數（人數上限，留空＝不限）" value={cap} onChangeText={(t) => setCap(t.replace(/[^\d]/g, ""))} keyboardType="numeric" placeholder="例如 6" />
          </View>
          <Btn small flex={false} label="儲存" onPress={() => patch({ groupCap: cap ? Number(cap) : null })} />
        </View>
        <Toggle label="小屋排行顯示個人名次" note="預設不顯示，避免同學互相比較；只顯示各小屋的總金幣" value={a.showPersonalRank} onChange={(x) => patch({ showPersonalRank: x })} />
      </Card>

      <Section title="檔案保存" />
      <Card>
        <T small>目前用量：{storage.data ? `${mb(storage.data.bytes)}・${storage.data.files} 個檔案` : "讀取中…"}</T>
        {a.filesPurgedAt ? <Note>檔案已於 {dueText(a.filesPurgedAt)} 刪除，成績與評語保留。</Note> : null}
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}>
            <Field label="自動刪除日期（只刪檔案，成績保留）" value={retention} onChangeText={setRetention} placeholder="例如 2027/06/30" />
          </View>
          <Btn small flex={false} label="儲存" onPress={() => {
            const d = retention.trim() ? parseTw(retention)?.slice(0, 10) : "";
            if (d === undefined) return flash("日期格式不正確", "例如 2027/06/30", true);
            void patch({ retentionUntil: d });
          }} />
        </View>
        <T tiny muted>刪除前 30 天、7 天、1 天會通知所有人下載備份。</T>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn small kind="grey" label="備份全部檔案" onPress={() => router.push(`/files/${id}?all=1`)} />
          <Btn small kind="grey" label="下載成績表" onPress={() => downloadScores(id!, a.title)} />
        </View>
        <Btn small flex={false} kind="cancel" label="刪除全部檔案" disabled={!!a.filesPurgedAt} onPress={async () => {
          if (!(await confirmSheet("刪除這份作業的全部檔案？", `${storage.data?.files ?? 0} 個檔案會永久刪除，分數與評語保留。建議先備份。`, "刪除", true, true))) return;
          try { const r = await api<{ deleted: number }>("POST", `/activities/${id}/purge`); flash("已刪除全部檔案", `${r.deleted} 個`); await reload(); await storage.reload(); } catch (e) { flashError(e); }
        }} />
      </Card>

      <LessonSheet activityId={id!} value={lessonEdit} onClose={() => setLessonEdit(null)} onDone={reload} />
      <ItemSheet value={itemEdit} onClose={() => setItemEdit(null)} onDone={reload} />
    </Screen>
  );
}

async function downloadScores(id: string, title: string) {
  try {
    const token = await accessToken();
    const res = await fetch(`${API_BASE}/api/activities/${id}/scores`, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error("下載失敗，請再試一次");
    if (Platform.OS === "web") {
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title}-成績.csv`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } else flash("請用網頁版下載成績表", "homework.hglobal1985.com");
  } catch (e) {
    flashError(e);
  }
}

function LessonSheet({ activityId, value, onClose, onDone }: { activityId: string; value: LessonView | "new" | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const isNew = value === "new";
  useEffect(() => {
    if (value === "new") {
      setTitle("");
      setDue("");
    } else if (value) {
      setTitle(value.title);
      setDue(isoToTwInput(value.dueAt));
    }
  }, [value]);
  const save = async () => {
    const dueAt = due.trim() ? parseTw(due) : "";
    if (dueAt === null) return flash("截止時間格式不正確", "例如 2027/01/09 23:59", true);
    setBusy(true);
    try {
      if (isNew) await api("POST", `/activities/${activityId}/lessons`, { title, dueAt });
      else await api("PATCH", `/lessons/${(value as LessonView).id}`, { title, dueAt });
      flash("已儲存");
      onClose();
      await onDone();
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={!!value} onClose={onClose} dirty={!!value && (isNew ? !!(title.trim() || due.trim()) : title !== value.title || due !== isoToTwInput(value.dueAt))} title={isNew ? "新增一堂" : "編輯這一堂"} footer={<><Btn label="取消" kind="cancel" onPress={onClose} /><Btn label="儲存" busy={busy} onPress={save} /></>}>
      <Field label="名稱" value={title} onChangeText={setTitle} placeholder="留空＝自動名稱（例如 第一週）；也可以自己取名" />
      <Field label="截止時間（台灣時間）" value={due} onChangeText={setDue} placeholder="2027/01/09 23:59" />
      {!isNew && value ? (
        <Btn kind="cancel" flex={false} label="刪除這一堂" onPress={async () => {
          if (!(await confirmSheet("刪除這一堂？", "這一堂的作業項目也會一起刪除。已經有人交作業就不能刪。", "刪除", true))) return;
          try { await api("DELETE", `/lessons/${value.id}`); flash("已刪除"); onClose(); await onDone(); } catch (e) { flashError(e); }
        }} />
      ) : null}
    </Sheet>
  );
}

type Draft = { name: string; note: string; mode: ItemMode; per: string; unit: string; maxPoints: string; minCount: string; points: string; fullScore: string; inTotal: boolean; kinds: Kind[]; reward: RewardDraft };
const toDraft = (i: ItemCard | null): Draft => ({
  name: i?.name ?? "",
  note: i?.note ?? "",
  mode: i?.mode ?? "count",
  per: i?.per != null ? String(i.per) : "1",
  unit: i?.unit ?? "張",
  maxPoints: i?.maxPoints != null ? String(i.maxPoints) : "",
  minCount: i?.minCount != null ? String(i.minCount) : "",
  points: i?.points != null ? String(i.points) : "5",
  fullScore: i?.fullScore != null ? String(i.fullScore) : "100",
  inTotal: i?.inTotal ?? true,
  kinds: i?.kinds ?? DEFAULT_KINDS.count,
  reward: toRewardDraft(i?.reward),
});

function ItemSheet({ value, onClose, onDone }: { value: { lessonId: string; item: ItemCard | null } | null; onClose: () => void; onDone: () => Promise<void> }) {
  const [d, setD] = useState<Draft>(toDraft(null));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (value) setD(toDraft(value.item));
  }, [value]);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const n = (s: string) => (s.trim() === "" ? null : Number(s));
  const save = async () => {
    setBusy(true);
    const body = { name: d.name, note: d.note, mode: d.mode, per: n(d.per), unit: d.unit, maxPoints: n(d.maxPoints), minCount: n(d.minCount), points: n(d.points), fullScore: n(d.fullScore), inTotal: d.inTotal, kinds: d.kinds, ...rewardBody(d.reward) };
    try {
      if (value?.item) await api("PATCH", `/items/${value.item.id}`, body);
      else await api("POST", `/lessons/${value!.lessonId}/items`, body);
      flash("已儲存", d.name);
      onClose();
      await onDone();
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  const num = (label: string, k: keyof Draft, ph = "") => (
    <View style={{ flex: 1 }}>
      <Field label={label} value={String(d[k])} onChangeText={(t) => set({ [k]: t.replace(/[^\d.]/g, "") } as Partial<Draft>)} keyboardType="numeric" placeholder={ph} />
    </View>
  );
  return (
    <Sheet open={!!value} onClose={onClose} dirty={!!value && JSON.stringify(d) !== JSON.stringify(toDraft(value.item))} title={value?.item ? "編輯作業項目" : "新增作業項目"} footer={<><Btn label="取消" kind="cancel" onPress={onClose} /><Btn label="儲存" busy={busy} disabled={!d.name.trim()} onPress={save} /></>}>
      <Field label="項目名稱" value={d.name} onChangeText={(t) => set({ name: t })} placeholder="例如：卸妝乳示範照" />
      <T small bold>評分方式</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {(Object.keys(MODES) as ItemMode[]).map((m) => (
          <Chip key={m} tone={d.mode === m ? "ok" : "plain"} label={MODES[m]} onPress={() => set({ mode: m, kinds: value?.item ? d.kinds : DEFAULT_KINDS[m], inTotal: m === "onsite" ? false : d.inTotal })} />
        ))}
      </View>
      {d.mode === "count" ? (
        <>
          <View style={{ flexDirection: "row", gap: 8 }}>{num("每件幾分", "per")}<View style={{ flex: 1 }}><Field label="單位" value={d.unit} onChangeText={(t) => set({ unit: t })} placeholder="張" /></View></View>
          <View style={{ flexDirection: "row", gap: 8 }}>{num("最高幾分（空白＝不限）", "maxPoints")}{num("至少幾件（選填）", "minCount")}</View>
        </>
      ) : null}
      {d.mode === "fixed" || d.mode === "pass" ? num("通過得幾分", "points") : null}
      {d.mode === "score" || d.mode === "onsite" ? num("滿分", "fullScore") : null}
      {d.mode === "stars" ? num("1 顆星幾分", "per") : null}
      <Toggle label="加入總分" value={d.inTotal} onChange={(x) => set({ inTotal: x })} />
      {d.mode !== "onsite" ? (
        <>
          <T small bold>學員可以交</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {(Object.keys(KINDS) as Kind[]).map((k) => (
              <Chip key={k} tone={d.kinds.includes(k) ? "ok" : "plain"} label={KINDS[k]} onPress={() => set({ kinds: d.kinds.includes(k) ? d.kinds.filter((x) => x !== k) : [...d.kinds, k] })} />
            ))}
          </View>
        </>
      ) : null}
      <T small bold>實體獎勵（選填）</T>
      <T tiny muted>完成這個項目可以得到的獎金、禮物或貼紙；遊戲裡的金幣獎勵不受影響。所有人都看得到。</T>
      <RewardEditor value={d.reward} onChange={(reward) => set({ reward })} />
      <Field label="說明（選填）" value={d.note} onChangeText={(t) => set({ note: t })} placeholder="例如：可加碼辦理" />
      {value?.item ? (
        <Btn kind="cancel" flex={false} label="刪除這個項目" onPress={async () => {
          if (!(await confirmSheet("刪除這個項目？", "已經有人交了就不能刪。", "刪除", true))) return;
          try { await api("DELETE", `/items/${value.item!.id}`); flash("已刪除"); onClose(); await onDone(); } catch (e) { flashError(e); }
        }} />
      ) : null}
    </Sheet>
  );
}
