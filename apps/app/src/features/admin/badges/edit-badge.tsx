/** 新增、修改一枚徽章：①做什麼 ②時段 ③多少 ④外觀，全部用點的；最上面隨時看得到這一句話。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, Field, flashText, Press, SegmentTabs, Stepper, SwitchRow, Text, type UndoInfo, useSheetDismiss } from "@kit/ui";
import { BADGE_KINDS, BADGE_UNITS, FEATURES, type AdminBadge, type Feature } from "@shared/walk/badge.ts";
import { BadgeMark } from "@/features/achieve/badge-mark";
import { TargetPick, type TargetKind } from "../parts/target-pick.tsx";
import { Stars } from "./index.tsx";
import { blank, bodyOf, change, type Form, formOf, isDrawn, kindOf, LEVEL, objOf, POOL, randomIcon, sentence, TIMES, type Time, unitOf, VERBS, whyNot } from "./verbs.ts";

type Step = "what" | "time" | "many" | "look";
const STEPS: { key: Step; label: string }[] = [{ key: "what", label: "做什麼" }, { key: "time", label: "時段" }, { key: "many", label: "多少" }, { key: "look", label: "外觀" }];

export default function EditBadge({ badge, onDone, onClose }: { badge: AdminBadge | null; onDone: (undo: UndoInfo) => void; onClose: () => void }) {
  const [start] = useState(() => (badge ? formOf(badge) : blank()));
  const [f, setF] = useState(start);
  const [step, setStep] = useState<Step>("what");
  const put = (p: Partial<Form>) => setF((x) => change(x, p));
  const drawn = !!badge && isDrawn(badge);
  const save = async () => {
    const body = drawn ? { title: f.title.trim(), about: f.about.trim(), level: f.level, active: f.active } : bodyOf(f);
    onDone((await api<{ undo: UndoInfo }>(badge ? "PUT" : "POST", badge ? `/admin/badges/${badge.id}` : "/admin/badges", body)).undo);
  };
  const drop = () =>
    void api<{ undo: UndoInfo }>("DELETE", `/admin/badges/${badge!.id}`).then(
      (r) => onDone(r.undo),
      (e) => flashText(errorText(e), "bad"),
    );
  const at = STEPS.findIndex((s) => s.key === step);
  return (
    <EditSheet tall title={badge ? "修改徽章" : "新增徽章"} dirty={!badge || JSON.stringify(f) !== JSON.stringify(start)} why={drawn ? undefined : whyNot(f)} saveLabel={badge ? "儲存" : "新增"} onSave={save} onClose={onClose}>
      <Live f={f} say={drawn ? `看完「${badge.targetName}」` : sentence(f)} />
      {drawn ? (
        <Text variant="callout" tone="muted">
          這是抽選出來的影片徽章，影片由系統挑，這裡可以改名稱、說明、難易度。
        </Text>
      ) : (
        <SegmentTabs perRow={4} options={STEPS.map((s, i) => ({ key: s.key, label: `${"①②③④"[i]} ${s.label}`, off: s.key === "time" && !objOf(f).times ? "這一種沒有時段可以選" : undefined }))} value={step} onChange={setStep} />
      )}
      {drawn ? <Look f={f} put={put} drawn /> : step === "what" ? <What f={f} put={put} /> : step === "time" ? <When f={f} put={put} /> : step === "many" ? <Many f={f} put={put} /> : <Look f={f} put={put} />}
      {!drawn && at < 3 ? <Button fullWidth variant="secondary" label="下一步" onPress={() => setStep(STEPS[at === 0 && !objOf(f).times ? 2 : at + 1]!.key)} /> : null}
      <SwitchRow label="開啟" sub={f.active ? "做到的人就會拿到" : "不再發新的；已經拿到的人照樣留著"} value={f.active} onChange={(active) => put({ active })} />
      {badge ? <Drop got={badge.got} onDrop={drop} /> : null}
    </EditSheet>
  );
}
function Live({ f, say }: { f: Form; say: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(12), borderRadius: 16, backgroundColor: c.accentSoft }}>
      <BadgeMark icon={f.icon} level={f.level} size={56} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="headline" lines={2}>
          {f.title || "還沒取名字"}
        </Text>
        <Text variant="callout" tone="muted" aria-live="polite">{`會員${say}，就拿到這一枚`}</Text>
      </View>
    </View>
  );
}
function What({ f, put }: { f: Form; put: (p: Partial<Form>) => void }) {
  const objects = VERBS[f.v]!.objects;
  const k = kindOf(f);
  const target = "target" in BADGE_KINDS[k] ? (BADGE_KINDS[k] as { target: "feature" | TargetKind }).target : null;
  return (
    <>
      <Chips label="動詞" options={VERBS.map((v, i) => ({ key: String(i), label: v.verb }))} value={String(f.v)} onChange={(v) => put({ v: Number(v) })} />
      {objects.length > 1 ? <Chips label="對象" options={objects.map((o, i) => ({ key: String(i), label: o.name }))} value={String(f.o)} onChange={(o) => put({ o: Number(o) })} /> : null}
      {target === "feature" && !objOf(f).feature ? (
        <>
          <Chips label="哪一個功能" options={(Object.keys(FEATURES) as Feature[]).map((x) => ({ key: x, label: FEATURES[x].label }))} value={f.target as Feature} onChange={(x) => put({ target: x })} />
          {f.target ? (
            <Text variant="callout" tone="muted">
              {FEATURES[f.target as Feature]?.about}
            </Text>
          ) : null}
        </>
      ) : target && target !== "feature" ? (
        <TargetPick key={target} path="/admin/badge-targets" kind={target} value={f.target} name={f.targetName} onPick={(x, targetName) => put({ target: x, targetName })} />
      ) : BADGE_KINDS[k].about ? (
        <Text variant="callout" tone="muted">
          {BADGE_KINDS[k].about}
        </Text>
      ) : null}
    </>
  );
}
function When({ f, put }: { f: Form; put: (p: Partial<Form>) => void }) {
  return <Chips label="什麼時候完成才算" options={(Object.keys(TIMES) as Time[]).map((key) => ({ key, label: TIMES[key] }))} value={f.time} onChange={(time) => put({ time })} />;
}
function Many({ f, put }: { f: Form; put: (p: Partial<Form>) => void }) {
  const one = "one" in BADGE_KINDS[kindOf(f)];
  const { sp } = useTheme();
  return (
    <>
      {one ? (
        <Text tone="muted">指定了就只有一個，不用設數量。</Text>
      ) : (
        <>
          <Stepper label="要達到多少" value={f.goal} min={1} max={100_000} unit={unitOf(f)} step={kindOf(f) === "minutes" ? 10 : 1} hint="按中間的數字可以直接打" onChange={(goal) => put({ goal })} />
          {kindOf(f) === "streak" && f.goal > 7 ? (
            <Text variant="callout" tone="warning">
              連續超過 7 天很難做到，建議最多 7 天。
            </Text>
          ) : null}
          <Chips label="單位" options={BADGE_UNITS.map((u) => ({ key: u, label: u }))} value={unitOf(f) as (typeof BADGE_UNITS)[number]} onChange={(unit) => put({ unit })} />
        </>
      )}
      <View style={{ gap: sp(4) }}>
        <Text variant="callout" bold>{`難易度：${LEVEL[f.level]}`}</Text>
        <Stars name="這一枚" size={30} value={f.level} onChange={(level) => put({ level })} />
      </View>
    </>
  );
}
function Look({ f, put, drawn }: { f: Form; put: (p: Partial<Form>) => void; drawn?: boolean }) {
  const { c, sp, sz } = useTheme();
  return (
    <>
      {drawn ? (
        <View style={{ gap: sp(4) }}>
          <Text variant="callout" bold>{`難易度：${LEVEL[f.level]}`}</Text>
          <Stars name="這一枚" size={30} value={f.level} onChange={(level) => put({ level })} />
        </View>
      ) : (
        <>
          <SegmentTabs options={[{ key: "default", label: "預設圖案" }, { key: "random", label: "隨機" }, { key: "pick", label: "自己選" }]} value={f.mode} onChange={(mode) => put({ mode, icon: mode === "random" ? randomIcon(f.icon) : f.icon })} />
          {f.mode === "random" ? <Button size="small" variant="secondary" icon="ph-shuffle" label="再抽一個" onPress={() => put({ icon: randomIcon(f.icon) })} /> : null}
          {f.mode === "pick" ? (
            <View role="radiogroup" aria-label="圖案" style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
              {POOL.map((x) => (
                <Press key={x} role="radio" aria-checked={f.icon === x} label={`圖案 ${x}`} onPress={() => put({ icon: x })} style={{ width: sz(46), height: sz(46), borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: f.icon === x ? c.accent : c.border, backgroundColor: f.icon === x ? c.accentSoft : c.surface }}>
                  <Text fixed style={{ fontSize: sz(24), lineHeight: sz(30) }}>
                    {x}
                  </Text>
                </Press>
              ))}
            </View>
          ) : null}
        </>
      )}
      <Field label="徽章名稱" value={f.title} max={30} hint={f.own ? undefined : "照條件自動取的，可以改"} onChange={(title) => put({ title })} />
      <Field label="說明（可以不寫）" value={f.about} max={100} multiline rows={2} placeholder={drawn ? undefined : sentence(f)} onChange={(about) => put({ about })} />
    </>
  );
}
function Drop({ got, onDrop }: { got: number; onDrop: () => void }) {
  const close = useSheetDismiss();
  return (
    <>
      <Button variant="danger" icon="trash-outline" label="刪除這一枚" onPress={() => close(onDrop)} />
      {got ? (
        <Text variant="caption" tone="muted">{`已經有 ${got} 人拿到，刪除以後他們的也會不見；只是不想再發，把「開啟」關掉就好。`}</Text>
      ) : null}
    </>
  );
}
