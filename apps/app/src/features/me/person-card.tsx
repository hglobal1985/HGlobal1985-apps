/**
 * 個人資訊卡：「我的」和每個人的個人頁共用這一份。長相是佈景的插座（profile），這裡只負責把會員資料變成它要的字。
 *   <PersonCard who={card} learn={{ seconds, lessons, streak }}>按鈕…</PersonCard>
 */
import type { ReactNode } from "react";
import { SkinPart } from "@kit/skin";
import { yearsSince } from "@shared/ai.ts";
import { type Card, ROLE_LABEL } from "@shared/member.ts";
import { twDay } from "@shared/time.ts";
import { placeText } from "@shared/walk/center.ts";
import type { MePage } from "@shared/walk/me.ts";

/** 「86 小時」「45 分鐘」。 */
const longText = (sec: number): string => (sec >= 3600 ? `${Math.floor(sec / 3600)} 小時` : `${Math.floor(sec / 60)} 分鐘`);

export function PersonCard({ who, learn, camera, onAvatar, onName, children }: { who: Card; learn?: MePage["learn"]; camera?: boolean; onAvatar?: () => void; onName?: () => void; children?: ReactNode }) {
  const stats = learn && (learn.seconds || learn.lessons || learn.streak)
    ? [
        { label: "學了", value: longText(learn.seconds) },
        { label: "看完", value: `${learn.lessons} 堂` },
        ...(learn.streak ? [{ label: "連續", value: `${learn.streak} 天`, strong: true }] : []),
      ]
    : [];
  return (
    <SkinPart
      part="profile"
      name={who.name}
      avatar={who.avatar}
      rankName={who.rankName}
      badge={who.badge}
      place={placeText(who)}
      titles={who.titles}
      years={who.kind !== "outsider" ? yearsSince(who.since, twDay(Date.now())) : null}
      stats={stats}
      roles={who.founder ? [] : [...new Set(who.roles.map((r) => ROLE_LABEL[r.role]))]}
      camera={camera}
      onAvatar={onAvatar}
      onName={onName}
      actions={children}
    />
  );
}
