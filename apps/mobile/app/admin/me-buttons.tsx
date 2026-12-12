import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, type Rank } from "@/api/client";
import { ME_TILE_NAMES } from "@/features/me/me-grid";
import { canUseSuperPage } from "@/features/perm/access";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { AppText, Button, Card, Check, EmptyState, NoticeBox, Screen, Section, Select, SettingsFooter } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const MAX = 4;
type V = { meQuickAll: string[]; meQuickRank: string[]; meQuickRankCode: string };

/**
 * 設定 ›「我」頁按鈕順序（超級管理員，杜杜龍 2026-12-12）：「我」頁最上面 4 個快捷按鈕的全站預設順序。
 * 兩組：所有人（含訪客）／指定獎銜以上的會員。依勾選的先後排順序；其餘按鈕收在「其他功能」。會員自己自訂過的照他自己的。
 * 整頁一個儲存鈕，離開前有未存的修改會先問。
 */
export default function MeButtonsScreen() {
  const { member } = useSession();
  const { config, reload } = useUiConfig();
  const ranks = useApi<Rank[]>("/ranks");
  const pick = (): V => ({ meQuickAll: config.app.meQuickAll, meQuickRank: config.app.meQuickRank, meQuickRankCode: config.app.meQuickRankCode });
  const [v, setV] = useState<V>(pick);
  const sig = JSON.stringify(pick());
  useEffect(() => setV(pick()), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const dirty = JSON.stringify(v) !== sig;
  const save = async (): Promise<boolean> => {
    if (v.meQuickAll.length !== MAX || v.meQuickRank.length !== MAX) return (setMsg({ tone: "danger", text: `兩組都要剛好選 ${MAX} 個按鈕。` }), false);
    setSaving(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ...v } });
      reload();
      setMsg({ tone: "success", text: "已儲存。沒有自訂過快捷按鈕的人，下次進「我」頁就會照新的順序。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const discard = () => setV(pick());
  useUnsavedPrompt({ dirty, save, discard });
  if (!canUseSuperPage(member, "admin/me-buttons")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以查看" /></Screen>;
  const toggle = (key: "meQuickAll" | "meQuickRank", k: string) =>
    setV((x) => {
      const cur = x[key];
      if (cur.includes(k)) return { ...x, [key]: cur.filter((y) => y !== k) };
      if (cur.length >= MAX) return (flashText(`最多 ${MAX} 個，請先取消一個`), x);
      return { ...x, [key]: [...cur, k] };
    });
  const group = (key: "meQuickAll" | "meQuickRank") => (
    <Card>
      <AppText variant="caption" tone="muted">
        依勾選的先後排順序（{v[key].length}／{MAX}）。目前順序：{v[key].map((k) => ME_TILE_NAMES.find((t) => t.key === k)?.label ?? k).join(" → ") || "（還沒選）"}
      </AppText>
      {ME_TILE_NAMES.map((t) => (
        <Check key={t.key} label={v[key].includes(t.key) ? `${v[key].indexOf(t.key) + 1}．${t.label}` : t.label} value={v[key].includes(t.key)} onChange={() => toggle(key, t.key)} />
      ))}
      <View>
        <Button variant="secondary" label="全部取消重選" onPress={() => setV((x) => ({ ...x, [key]: [] }))} />
      </View>
    </Card>
  );
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />}>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
      <NoticeBox text="這裡設定「我」頁最上面 4 個快捷按鈕的全站預設順序。所有人（含訪客）都看得到全部的按鈕；沒有權限的按鈕點了會說明原因。會員自己按「自訂快捷按鈕」改過的，照他自己的設定。" />
      <Section title="所有人（含訪客）">{group("meQuickAll")}</Section>
      <Section title="指定獎銜以上的會員">
        <Card>
          <Select label="從哪個獎銜開始用下面這一組" value={v.meQuickRankCode} options={(ranks.data ?? []).filter((r) => r.code !== "none").map((r) => ({ key: r.code, label: `${r.name}以上` }))} onChange={(k) => setV((x) => ({ ...x, meQuickRankCode: k }))} />
        </Card>
        {group("meQuickRank")}
      </Section>
    </Screen>
  );
}
