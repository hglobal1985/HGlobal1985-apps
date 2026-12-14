import { useState } from "react";
import { api, type AssistMember } from "@/api/client";
import { MemberEditSheet, memberMissing, type MemberStatus, type MemberVals } from "@/features/profile/member-fields";
import { useApi, useSession } from "@/state/session";
import { isSuperAdmin } from "@/lib/roles";
import { flashText } from "@/ui/flash-notice";

/**
 * 協助修改面板（代填會員資料）：欄位畫面與規則全部用共用模組 MemberFields（杜杜龍 2026-12-10：會員自己的「會員基本資料」也用同一份）。
 * 這裡只負責：帶入會員目前的資料、算出有改的欄位、送到中央（改完直接生效、中央會通知會員）。
 * 已移除「個人頁 ›」連結（杜杜龍 2026-12-10）。
 */
export function AssistEditSheet({ member, rankOptions, onClose, onSaved, status }: { member: AssistMember; rankOptions: { value: string; label: string }[]; onClose: () => void; onSaved: () => void; status?: MemberStatus }) {
  const start: MemberVals = {
    rank: member.rank,
    system: member.system,
    center: member.center,
    plat: member.uplinePlatinum,
    diam: member.uplineDiamond,
    amg: member.afterMeetingGroup,
    join: member.joinDate,
    title: member.jobTitle.join("、"),
    legal: member.legalName,
  };
  const [v, setV] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 安麗新朋友、如何得知此 App？（串接指令 2026-12-14.1：協助窗口也可以代改）。
  const [nc, setNc] = useState(!!member.amwayNewcomer);
  const [ref, setRef] = useState({ referral: member.appReferral ?? "", detail: member.appReferralDetail ?? "" });
  const ncKeys = ["legal", "title", "join", "plat", "diam", "system", "center"] as (keyof MemberVals)[];
  const keys = (Object.keys(start) as (keyof MemberVals)[]).filter((k) => (!nc || ncKeys.includes(k)) && v[k].trim() !== start[k].trim());
  const ncChanged = nc !== !!member.amwayNewcomer;
  // 「如何得知此 App？」三種狀態都顯示、都可以改（杜杜龍 2026-12-14）。
  const refChanged = ref.referral !== (member.appReferral ?? "");
  const detailChanged = ref.detail.trim() !== (member.appReferralDetail ?? "").trim();
  // 原本清單沒有的獎銜（例如舊代碼）也要能顯示名稱。
  const ranks = member.rank && member.rank !== "none" && !rankOptions.some((o) => o.value === member.rank) ? [...rankOptions, { value: member.rank, label: member.rankLabel }] : rankOptions;

  // 必填（杜杜龍 2026-12-10，和會員自己的面板同一套 memberMissing）：除了職稱全部要填。
  const hg = useApi<{ hglobalSystems: string[]; newcomer?: { unknown: string }; appReferral?: { options: { value: string; label: string }[]; detailWhen: { option: string; label: string; suggest: string }[] }; nonAmwayLabel?: string }>("/me/central-profile");
  const missing = memberMissing(v, { amway: true, hglobalSystems: hg.data?.hglobalSystems ?? [], newcomer: nc && hg.data?.newcomer ? { unknown: hg.data.newcomer.unknown, referral: hg.data.appReferral ? ref.referral : "x" } : null, refDetail: { needed: !!hg.data?.appReferral?.detailWhen.some((w) => w.option === ref.referral), detail: ref.detail, required: !!hg.data?.appReferral, value: ref.referral } });
  const [showBad, setShowBad] = useState(false);
  // 超級管理員代替編輯：必填沒填也能儲存（杜杜龍 2026-12-10）；其他協助窗口照舊要填完。
  const superAdmin = isSuperAdmin(useSession().member);
  const save = async () => {
    if (missing.length && !superAdmin) {
      setShowBad(true);
      return setError("還有必填欄位沒填（標示橘框的欄位；只有職稱可以不填）");
    }
    const body: Record<string, unknown> = {};
    for (const k of keys) {
      const x = v[k].trim();
      if (k === "rank") body.rank = x || null;
      if (k === "system") body.education_system = x || null;
      if (k === "center") body.education_center = x || null;
      if (k === "plat") body.upline_platinum = x || null;
      if (k === "diam") body.upline_diamond = x || null;
      if (k === "amg") body.after_meeting_group = x || null;
      if (k === "join") body.join_date = x || null;
      if (k === "legal") body.legal_name = x || null;
      if (k === "title") body.job_title = x.split(/[,，、]+/).map((t) => t.trim()).filter(Boolean);
    }
    if (ncChanged) body.amway_newcomer = nc;
    if (refChanged) body.app_referral = ref.referral || null;
    if (detailChanged) body.app_referral_detail = ref.detail.trim() || null;
    setBusy(true);
    setError(null);
    try {
      await api("PUT", `/assist/member/${encodeURIComponent(member.memberId)}`, body);
      flashText("已協助修改，會員會收到通知");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <MemberEditSheet
      status={status}
      couple={status ? { name: member.name, legalName: member.legalName, memberId: member.memberId } : undefined}
      onClose={onClose}
      onSave={save}
      dirty={keys.length > 0 || ncChanged || refChanged || detailChanged}
      busy={busy}
      error={error}
      vals={v}
      start={start}
      onChange={(patch) => setV((st) => ({ ...st, ...patch }))}
      name={member.name}
      avatarUrl={member.avatarUrl}
      rankOptions={ranks}
      amway={{ nonAmway: false }}
      identity={{ ask: false, nonLocked: true, onPick: (id) => setNc(id === "newcomer") }}
      nonAmwayLabel={hg.data?.nonAmwayLabel}
      newcomer={
        hg.data?.newcomer
          ? {
              on: nc,
              onToggle: () => setNc((x) => !x),
              unknown: hg.data.newcomer.unknown,
              referral: hg.data.appReferral ? { value: ref.referral, detail: ref.detail, options: hg.data.appReferral.options, detailWhen: hg.data.appReferral.detailWhen, onChange: (p) => setRef((st) => ({ referral: p.referral ?? st.referral, detail: p.detail ?? st.detail })) } : undefined,
            }
          : undefined
      }
      bad={showBad ? missing : []}
      tags={member.awardSyncedWith ? { rank: "與配偶同步" } : undefined}
    />
  );
}
