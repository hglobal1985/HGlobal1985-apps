import { useEffect, useState } from "react";
import { api, type Couple, type CouplesPage } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { useTheme } from "@/theme/theme";
import { OutlinePill } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { findCouple } from "./couple-match";

/**
 * 夫妻綁定標籤（杜杜龍 2026-12-11）：會員資料／上台者預設資料面板最上面，身分膠囊旁邊。
 * 這個人已經綁定夫妻就顯示「與 ○○ 是夫妻」，點一下（輸入 ok 確認）就解除；沒綁定就不顯示。
 * 夫妻名單只存在中央，這裡每次打開面板都向中央查（只有超級管理員會看到這個標籤）。
 */
export function CoupleTag({ name, legalName, memberId }: { name: string; legalName?: string | null; memberId?: string | null }) {
  const { c } = useTheme();
  const [hit, setHit] = useState<{ couple: Couple; partner: string } | null>(null);
  useEffect(() => {
    let alive = true;
    // 杜杜龍 2026-12-11 回報：會員的 name 是暱稱（例如 Matte），夫妻名單存的是真實姓名，只用暱稱搜尋會找不到。
    // 真實姓名先查、再用暱稱查，找到就停。
    const qs = [...new Set([legalName ?? "", name].map((x) => x.trim().slice(0, 50)).filter(Boolean))];
    (async () => {
      for (const q of qs) {
        try {
          const r = await api<CouplesPage>("GET", `/assist/couples?q=${encodeURIComponent(q)}`);
          const f = findCouple(r.items, { name, legalName, memberId });
          if (f) return alive && setHit(f);
        } catch {
          return; // 查不到就不顯示標籤，不影響編輯資料
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [name, legalName, memberId]);
  if (!hit) return null;
  const unbind = async () => {
    if (!(await confirmDanger("解除這一對夫妻？", `「${hit.couple.label}」解除後，上手白金／上手鑽石填這一對的地方會改回只顯示當初填的名字。要解除請輸入 ok。`, "解除"))) return;
    try {
      const r = await api<{ ok: true; unbound: boolean }>("DELETE", `/assist/couples/${encodeURIComponent(hit.couple.id)}`);
      setHit(null);
      flashText(r.unbound ? "已解除，相關會員資料已改回單人名字" : "已解除夫妻綁定");
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  return <OutlinePill icon="heart-outline" text={`與 ${hit.partner} 是夫妻`} tone="accent" trailIcon="close-circle" trailColor={c.danger} onPress={() => void unbind()} label={`與 ${hit.partner} 是夫妻，點一下解除`} />;
}

/**
 * 會員本人的夫妻膠囊（杜杜龍 2026-12-11：夫妻膠囊也要給會員本人看得到）：會員自己的「會員基本資料」面板最上面。
 * 只能看、不能點（解除由超級管理員在夫妻管理處理）；不是夫妻就不顯示。資料來自 GET /me/couple（中央的夫妻名單，不另存）。
 */
export function SelfCoupleTag() {
  const [v, setV] = useState<{ display: string | null; partner: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    api<{ display: string | null; partner: string | null }>("GET", "/me/couple")
      .then((r) => alive && setV(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!v?.display) return null;
  return <OutlinePill icon="heart-outline" text={v.partner ? `與 ${v.partner} 是夫妻` : `夫妻：${v.display}`} tone="accent" />;
}
