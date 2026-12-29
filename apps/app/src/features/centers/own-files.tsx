/** 中心自己的附件（不屬於任何課程）：列出來、打開；放的人可以改名稱、改誰可以打開、刪除（五秒內可以復原）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { go, openOutside } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, BottomSheet, Button, Chips, Field, flashText, Icon, ListRow, Menu, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import { CENTER_FILE_SCOPES, type CenterFileScope, type GateWhy, VIEW_SCOPE_LABEL } from "@shared/gate.ts";
import { SITES } from "@shared/sites.ts";
import { sizeText } from "@shared/text.ts";
import { dayText, twDay } from "@shared/time.ts";
import type { CenterFile } from "@shared/walk/center.ts";
import { fileIcon } from "../files/icons.ts";
import { explainShut } from "../share/explain.ts";
import { type FileUrl, viewFile } from "../files/view.ts";

export function ScopePick({ value, onChange }: { value: CenterFileScope; onChange: (v: CenterFileScope) => void }) {
  return <Chips label="誰可以打開" value={value} onChange={onChange} options={CENTER_FILE_SCOPES.map((k) => ({ key: k, label: VIEW_SCOPE_LABEL[k] }))} />;
}

/** 這個範圍打不開是哪一種原因（gate.ts 的 scopeCheck）；所有會員都能開的只差登入。 */
const WHY: Record<CenterFileScope, GateWhy | null> = { hglobal: "partner", center: "center", members: null };
function open(url: string, f: CenterFile, signedIn: boolean): void {
  if (!f.open) return void (!signedIn ? askLogin("登入後才能打開") : explainShut({ why: WHY[f.scope], text: f.why }) || flashText(f.why, "plain"));
  if (f.kind === "link") return f.url!.startsWith(`${SITES.learn}/`) ? go(f.url!.slice(SITES.learn.length)) : openOutside(f.url!);
  const ask = (play: boolean) => api<FileUrl>("POST", `${url}/files/${f.id}/open`, play ? { play } : {});
  viewFile({ id: f.id, name: f.name, type: f.type, size: f.size, ask: () => ask(true), save: () => ask(false), gate: f.save });
}

export function OwnFiles({ list, url }: { list: readonly CenterFile[]; url: string }) {
  const { c, sp } = useTheme();
  const viewer = useViewer();
  const [fix, setFix] = useState<CenterFile | null>(null);
  const fresh = () => refresh(url);
  const remove = (f: CenterFile) =>
    void api<{ undo: UndoInfo }>("DELETE", `${url}/files/${f.id}`)
      .then(({ undo }) => {
        void fresh();
        undoBar(undo, fresh);
      })
      .catch((e) => flashText(errorText(e), "bad"));
  return (
    <View style={{ gap: sp(4) }}>
      {list.map((f) => {
        const [icon] = fileIcon(f.type);
        return (
          <ListRow
            key={f.id}
            icon={icon}
            title={f.name}
            subtitle={f.open ? [f.size ? sizeText(f.size) : "", dayText(twDay(Date.parse(f.at))), f.mine ? VIEW_SCOPE_LABEL[f.scope] : ""].filter(Boolean).join("・") : f.why}
            right={f.open ? undefined : <Icon name="lock-closed" size={20} color={c.textMuted} />}
            onPress={() => open(url, f, !!viewer)}
            action={
              f.mine ? (
                <Menu
                  label={`「${f.name}」的更多動作`}
                  items={[
                    { label: "改名稱、誰可以打開", icon: "create-outline", onPress: () => setFix(f) },
                    { label: "刪除", icon: "trash-outline", danger: true, onPress: () => remove(f) },
                  ]}
                />
              ) : undefined
            }
          />
        );
      })}
      {fix ? <Fix file={fix} url={url} onClose={() => setFix(null)} /> : null}
    </View>
  );
}

function Fix({ file, url, onClose }: { file: CenterFile; url: string; onClose: () => void }) {
  return (
    <BottomSheet title="改附件" onClose={onClose}>
      <FixBody file={file} url={url} />
    </BottomSheet>
  );
}
function FixBody({ file, url }: { file: CenterFile; url: string }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [name, setName] = useState(file.name);
  const [scope, setScope] = useState(file.scope);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", `${url}/files/${file.id}`, { name, scope });
      const fresh = () => refresh(url);
      void fresh();
      close(() => undoBar(undo, fresh));
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: sp(12) }}>
      <Field label="名稱" value={name} onChange={setName} max={160} />
      <ScopePick value={scope} onChange={setScope} />
      <Button fullWidth label="儲存" loading={busy} disabled={!name.trim()} onPress={() => void save()} />
    </View>
  );
}
