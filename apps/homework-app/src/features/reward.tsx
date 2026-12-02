/**
 * 實體獎勵（杜杜龍 2026-12-02）：作業項目與組別獎勵可以設定「獎金（自訂金額）、禮物、貼紙」，和遊戲裡的虛擬獎勵（金幣、任務）分開。
 * 全 App 顯示與編輯實體獎勵一律用這個檔：RewardChips（顯示）、RewardEditor（輸入欄位）、GroupRewardSheet（老師設定組別獎勵）。
 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { hasReward, type GroupRewardRow, type PhysicalReward } from "@homework/contract";
import { api } from "@/api/client";
import { Btn, Chip, Field, flash, flashError, Seg, Sheet, T } from "@/kit";

export const rewardLabels = (r: PhysicalReward | null | undefined): string[] => {
  if (!r) return [];
  const out: string[] = [];
  if (r.cash != null && r.cash > 0) out.push(`💰 獎金 ${r.cash.toLocaleString("en-US")} 元`);
  if (r.gift) out.push(`🎁 禮物：${r.gift}`);
  if (r.sticker) out.push(`⭐ 貼紙：${r.sticker}`);
  return out;
};

/** 顯示一份實體獎勵（沒有任何獎勵就什麼都不畫）。 */
export function RewardChips({ reward }: { reward: PhysicalReward | null | undefined }) {
  const labels = rewardLabels(reward);
  if (!labels.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {labels.map((l) => <Chip key={l} tone="gold" label={l} />)}
    </View>
  );
}

export type RewardDraft = { cash: string; gift: string; sticker: string };
export const toRewardDraft = (r?: PhysicalReward | null): RewardDraft => ({ cash: r?.cash != null ? String(r.cash) : "", gift: r?.gift ?? "", sticker: r?.sticker ?? "" });
/** 送給後端的欄位（rewardCash／rewardGift／rewardSticker）。 */
export const rewardBody = (d: RewardDraft) => ({ rewardCash: d.cash.trim() === "" ? null : Number(d.cash), rewardGift: d.gift.trim(), rewardSticker: d.sticker.trim() });

/** 三個輸入欄位：獎金（元）、禮物、貼紙；空白＝沒有。 */
export function RewardEditor({ value, onChange }: { value: RewardDraft; onChange: (d: RewardDraft) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Field label="💰 獎金（元，空白＝沒有）" value={value.cash} onChangeText={(t) => onChange({ ...value, cash: t.replace(/\D/g, "").slice(0, 7) })} keyboardType="numeric" placeholder="例如 100" />
      <Field label="🎁 禮物（名稱，空白＝沒有）" value={value.gift} onChangeText={(t) => onChange({ ...value, gift: t })} placeholder="例如 保溫杯" maxLength={40} />
      <Field label="⭐ 貼紙（名稱，空白＝沒有）" value={value.sticker} onChangeText={(t) => onChange({ ...value, sticker: t })} placeholder="例如 小花貼紙" maxLength={40} />
    </View>
  );
}

/**
 * 老師設定組別獎勵：排名方式（各組成員總分加總／平均）＋第幾名的組別（每位成員）得到什麼。
 * 名次可以新增到最多 10 個；整個名次三樣都空白就等於不設。實際發放（轉帳、寄禮物）在 App 外由老師處理。
 */
export function GroupRewardSheet({ open, id, mode, rewards, onClose, onDone }: { open: boolean; id: string; mode: "sum" | "avg"; rewards: GroupRewardRow[]; onClose: () => void; onDone: () => void }) {
  const init = () => ({ mode, rows: (rewards.length ? rewards : [{ rank: 1, reward: { cash: null, gift: "", sticker: "" } }]).map((r) => ({ rank: r.rank, d: toRewardDraft(r.reward) })) });
  const [st, setSt] = useState(init);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setSt(init());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = open && JSON.stringify(st) !== JSON.stringify(init());
  const save = async () => {
    setBusy(true);
    try {
      await api("PUT", `/activities/${id}/group-rewards`, { mode: st.mode, rewards: st.rows.map((r) => ({ rank: r.rank, ...rewardBody(r.d) })) });
      flash("已儲存組別獎勵");
      onClose();
      onDone();
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  const nextRank = Math.min(10, Math.max(0, ...st.rows.map((r) => r.rank)) + 1);
  return (
    <Sheet open={open} onClose={onClose} dirty={dirty} title="組別獎勵" footer={<><Btn label="取消" kind="cancel" onPress={onClose} /><Btn label="儲存" busy={busy} onPress={save} /></>}>
      <T small muted>課程結束時，依排名給前幾名的組別，每位成員各得一份。實際發放（轉帳、寄禮物）請在 App 外處理。</T>
      <T small bold>排名方式</T>
      <Seg<"sum" | "avg"> items={[["sum", "成員總分加總"], ["avg", "成員平均分數"]]} value={st.mode} onChange={(m) => setSt((s) => ({ ...s, mode: m }))} />
      <T tiny muted>人數不同的組別，用「平均」比較公平。</T>
      {st.rows.map((r, i) => (
        <View key={r.rank} style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <T bold>{`第 ${r.rank} 名的組別，每人得到`}</T>
            {st.rows.length > 1 ? <Btn small flex={false} kind="grey" label="刪除" onPress={() => setSt((s) => ({ ...s, rows: s.rows.filter((_, k) => k !== i) }))} /> : null}
          </View>
          <RewardEditor value={r.d} onChange={(d) => setSt((s) => ({ ...s, rows: s.rows.map((x, k) => (k === i ? { ...x, d } : x)) }))} />
        </View>
      ))}
      {st.rows.length < 10 ? <Btn small flex={false} kind="grey" label={`＋新增第 ${nextRank} 名`} onPress={() => setSt((s) => ({ ...s, rows: [...s.rows, { rank: nextRank, d: toRewardDraft() }] }))} /> : null}
    </Sheet>
  );
}

export { hasReward };
