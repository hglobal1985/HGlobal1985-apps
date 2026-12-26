/** 三件小事：清單由上往下是優先順序，可以拖；右邊（手機在下面）看某一種會員接下來七天會看到什麼。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, FormBlock, Icon, IconButton, lazyPart, Press, SortList, Stepper, Switch, SwitchRow, Text, type IconName } from "@kit/ui";
import { ANYONE, EVERY_DAY, taskDo, taskLine, type Task, type TaskOptions, type TaskSetting } from "@shared/walk/task.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { Preview } from "./preview.tsx";
import { taskSay } from "./say.ts";

const EditTask = lazyPart(() => import("./edit-task"));
const NONE: TaskOptions = { ranks: [], units: [], names: {} };
const fresh = (): Task => ({ id: `t${Date.now().toString(36)}`, on: true, do: "lesson", target: "", n: 1, text: "", who: ANYONE, when: EVERY_DAY, pin: false });
const why = (v: TaskSetting) => (v.list.some((t) => t.on && ["lesson", "course", "series", "link"].includes(t.do) && !t.target) ? "有一件還沒選要看哪一個" : undefined);

export default function TasksPage() {
  return (
    <SettingPage<TaskSetting> code="tasks" why={why}>
      {(v, set) => <Body v={v} set={set} />}
    </SettingPage>
  );
}
function Body({ v, set }: { v: TaskSetting; set: (patch: Partial<TaskSetting>) => void }) {
  const { data } = useApi<TaskOptions>("/admin/tasks/options", { fresh: 60_000 });
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Task | null>(null);
  const o = useMemo(() => ({ ...(data ?? NONE), names: { ...data?.names, ...picked } }), [data, picked]);
  const has = !!open && v.list.some((t) => t.id === open.id);
  return (
    <>
      <Cols
        left={
          <>
            <FormBlock title="每天出現幾件">
              <SwitchRow icon="ph-check-circle" label="開啟三件小事" sub={v.on ? "會員打開首頁就看得到" : "首頁不會出現，小樹和連續天數還在"} value={v.on} onChange={(on) => set({ on })} />
              <Stepper label="一天幾件" value={v.n} min={1} max={6} unit="件" onChange={(n) => set({ n })} />
              <Stepper label="每天的學習目標" hint="首頁小樹那一條進度，看滿就達標" value={v.goal} min={5} max={240} step={5} unit="分鐘" onChange={(goal) => set({ goal })} />
            </FormBlock>
            <FormBlock title="任務清單" hint="排在上面的先挑。沒有設「固定出現」的，每天輪流換。有沒有做到由系統自己看，會員不用打勾。">
              {v.list.length ? <SortList items={v.list} keyOf={(t) => t.id} label={(t) => taskLine(t, o.names[t.target])} onChange={(list) => set({ list })} render={(t) => <Row t={t} o={o} onOpen={() => setOpen(t)} onFlip={(on) => set({ list: v.list.map((x) => (x.id === t.id ? { ...x, on } : x)) })} />} /> : <EmptyState compact icon="ph-check-circle" title="還沒有任務" body="加一件，或到右上角的修改紀錄還原成原本的。" />}
              <Button fullWidth variant="secondary" icon="add" label="加一件" disabled={v.list.length >= 50} onPress={() => setOpen(fresh())} />
            </FormBlock>
          </>
        }
        right={<Preview set={v} o={o} />}
      />
      {open ? (
        <EditTask
          task={open}
          isNew={!has}
          o={o}
          onName={(id, name) => setPicked((x) => ({ ...x, [id]: name }))}
          onSave={(t) => set({ list: has ? v.list.map((x) => (x.id === t.id ? t : x)) : [t, ...v.list] })}
          onDrop={() => set({ list: v.list.filter((x) => x.id !== open.id) })}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
function Row({ t, o, onOpen, onFlip }: { t: Task; o: TaskOptions; onOpen: () => void; onFlip: (on: boolean) => void }) {
  const { c, sp, sz } = useTheme();
  const line = taskLine(t, o.names[t.target]);
  const it = taskDo(t.do)!;
  const lost = !!it.target && it.target !== "event" && !t.target;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(6), minHeight: sz(64) }}>
      <Press squeeze="row" label={`修改「${line}」`} onPress={onOpen} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10), paddingVertical: sp(8), opacity: t.on ? 1 : 0.5 }}>
        <Icon name={it.icon as IconName} size={24} color={c.accentText} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={2}>
            {line}
          </Text>
          <Text variant="caption" tone={lost ? "danger" : "muted"} lines={2}>
            {lost ? "還沒選要看哪一個" : taskSay(t, o)}
          </Text>
        </View>
      </Press>
      {t.pin ? <IconButton icon="ph-push-pin-fill" label="固定出現" disabled /> : null}
      <Switch label={`開啟「${line}」`} value={t.on} onChange={onFlip} />
    </View>
  );
}
