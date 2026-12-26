/** 一件小事：做什麼、指定哪一個、做多少、給誰看、什麼時候出現。改好按「好」回到清單，再按發布才生效。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Chips, DateSelect, EditSheet, Field, Fold, SegmentTabs, Select, Stepper, SwitchRow, Text, useSheetDismiss, type IconName } from "@kit/ui";
import { KIND_LABEL, KINDS, ROLE_CODES, ROLE_LABEL } from "@shared/member.ts";
import { ANYONE, TASK_DOS, taskDo, taskLine, type Task, type TaskDo, type TaskOptions, type TaskWhen, type TaskWho } from "@shared/walk/task.ts";
import { TargetPick } from "../parts/target-pick.tsx";
import { WEEK, whoSay } from "./say.ts";

const WHEN = [{ key: "day", label: "每天" }, { key: "week", label: "星期幾" }, { key: "range", label: "某段日期" }, { key: "event", label: "活動前" }] as const;
export default function EditTask({ task, isNew, o, onName, onSave, onDrop, onClose }: { task: Task; isNew: boolean; o: TaskOptions; onName: (id: string, name: string) => void; onSave: (t: Task) => void; onDrop: () => void; onClose: () => void }) {
  const [t, setT] = useState(task);
  const put = (patch: Partial<Task>) => setT((x) => ({ ...x, ...patch }));
  const it = taskDo(t.do)!;
  const need = it.target && it.target !== "event" && !t.target;
  const link = t.do === "link";
  const badLink = link && !!t.target && !/^(https:\/\/|\/(?!\/))/.test(t.target);
  return (
    <EditSheet
      tall
      title={isNew ? "加一件小事" : "修改這件小事"}
      subtitle={taskLine(t, o.names[t.target])}
      dirty={isNew || JSON.stringify(t) !== JSON.stringify(task)}
      saveLabel="好"
      why={need ? (link ? "先貼上網址" : "先選要看哪一個") : badLink ? "網址要用 https:// 開頭" : undefined}
      onSave={() => onSave({ ...t, text: t.text.trim(), target: t.target.trim() })}
      onClose={onClose}
    >
      <Select label="做什麼" value={t.do} options={(Object.keys(TASK_DOS) as TaskDo[]).map((k) => ({ key: k, label: TASK_DOS[k].label, sub: TASK_DOS[k].hint, icon: TASK_DOS[k].icon as IconName }))} hint={it.hint} onChange={(k) => put({ do: k, target: "", n: taskDo(k)?.n ?? 1, when: t.when.on === "event" && k !== "enroll" ? { ...t.when, on: "day" } : t.when })} />
      {link ? (
        <Field label="網址" kind="url" value={t.target} max={300} placeholder="https://" onChange={(target) => put({ target })} />
      ) : it.target ? (
        <TargetPick
          path="/admin/tasks/targets"
          kind={it.target === "link" ? "course" : it.target}
          value={t.target}
          name={o.names[t.target] ?? ""}
          blank={it.target === "event" ? "任何一場活動都可以" : undefined}
          onPick={(target, name) => {
            if (target) onName(target, name);
            put({ target });
          }}
        />
      ) : null}
      {it.unit ? <Stepper label="做多少" value={t.n} min={1} max={99} unit={it.unit} onChange={(n) => put({ n })} /> : null}
      <Who w={t.who} o={o} onChange={(who) => put({ who })} />
      <When w={t.when} enroll={t.do === "enroll"} onChange={(when) => put({ when })} />
      <Field label={link ? "顯示的文字" : "自己寫文字（可以不寫）"} value={t.text} max={40} placeholder={taskLine({ ...t, text: "" }, o.names[t.target])} onChange={(text) => put({ text })} />
      <SwitchRow icon="ph-push-pin" label="固定出現" sub="符合條件的那幾天一定有它；不固定的輪流換" value={t.pin} onChange={(pin) => put({ pin })} />
      {isNew ? null : <Drop onDrop={onDrop} />}
    </EditSheet>
  );
}
function Drop({ onDrop }: { onDrop: () => void }) {
  const close = useSheetDismiss();
  return <Button variant="danger" icon="trash-outline" label="刪掉這一件" onPress={() => close(onDrop)} />;
}
function Who({ w, o, onChange }: { w: TaskWho; o: TaskOptions; onChange: (w: TaskWho) => void }) {
  const { sp } = useTheme();
  const ranks = o.ranks.map((r) => ({ key: r.code, label: r.name }));
  const all = JSON.stringify(w) === JSON.stringify(ANYONE);
  return (
    <Fold title="給誰看" sub={whoSay(w, o)} defaultOpen={!all}>
      <View style={{ gap: sp(14), paddingBottom: sp(8) }}>
        <Pick title="身分" none="都不選＝不限">
          <Chips label="身分" options={KINDS.map((k) => ({ key: k, label: KIND_LABEL[k] }))} many={w.kinds} onMany={(kinds) => onChange({ ...w, kinds })} />
        </Pick>
        <Select label="獎銜最低" placeholder="不限" value={w.min || null} options={ranks} onChange={(min) => onChange({ ...w, min })} onClear={() => onChange({ ...w, min: "" })} />
        <Select label="獎銜最高" placeholder="不限" value={w.max || null} options={ranks} onChange={(max) => onChange({ ...w, max })} onClear={() => onChange({ ...w, max: "" })} />
        <Pick title="職務" none="都不選＝不限">
          <Chips label="職務" options={ROLE_CODES.map((r) => ({ key: r, label: ROLE_LABEL[r] }))} many={w.roles} onMany={(roles) => onChange({ ...w, roles })} />
        </Pick>
        <Pick title="中心" none="都不選＝每個中心">
          <Chips label="中心" options={o.units.map((u) => ({ key: u.id, label: u.name }))} many={w.units} onMany={(units) => onChange({ ...w, units })} />
        </Pick>
      </View>
    </Fold>
  );
}
function Pick({ title, none, children }: { title: string; none: string; children: React.ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(6) }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(8) }}>
        <Text variant="callout" bold>
          {title}
        </Text>
        <Text variant="caption" tone="muted">
          {none}
        </Text>
      </View>
      {children}
    </View>
  );
}
function When({ w, enroll, onChange }: { w: TaskWhen; enroll: boolean; onChange: (w: TaskWhen) => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(10) }}>
      <Text variant="callout" bold>
        什麼時候出現
      </Text>
      <SegmentTabs perRow={4} options={WHEN.filter((x) => enroll || x.key !== "event")} value={w.on} onChange={(on) => onChange({ ...w, on })} />
      {w.on === "week" ? <Chips label="星期幾" options={WEEK.map((d, i) => ({ key: String(i), label: d }))} many={w.days.map(String)} onMany={(d) => onChange({ ...w, days: d.map(Number).sort() })} /> : null}
      {w.on === "range" ? (
        <>
          <DateSelect label="從哪一天" clearable value={w.from || null} onChange={(from) => onChange({ ...w, from: from ?? "" })} />
          <DateSelect label="到哪一天" clearable min={w.from || undefined} value={w.to || null} onChange={(to) => onChange({ ...w, to: to ?? "" })} />
        </>
      ) : null}
      {w.on === "event" ? <Stepper label="活動前幾天開始出現" value={w.before} min={0} max={60} unit="天" onChange={(before) => onChange({ ...w, before })} /> : null}
    </View>
  );
}
