/**
 * 個人資訊卡：「我的」和每個人的個人頁共用這一份。長相是佈景的插座（profile），這裡只負責把會員資料變成它要的字。
 * 學習數字每個人的都看得到，沒登入也一樣（杜杜龍 2026-12-28）；看了哪些課只有本人和他同意的人看得到。
 *   <PersonCard who={card} learn={{ seconds, lessons, streak }} fans={5} onFans={…} />
 */
import { SkinPart } from "@kit/skin";
import { yearsSince } from "@shared/ai.ts";
import { type Card, ROLE_LABEL } from "@shared/member.ts";
import { count } from "@shared/text.ts";
import { twDay } from "@shared/time.ts";
import { placeText } from "@shared/walk/center.ts";
import { barcodeName } from "@shared/am-card.ts";
import type { MePage } from "@shared/walk/me.ts";

type Props = { who: Card; learn: MePage["learn"]; fans: number; onFans: () => void; camera?: boolean; /** 管理他的人物照（按頭像是看大張）。 */ onCamera?: () => void; onAvatar?: () => void; onName?: () => void; /** 自己的那一張：下面有「通行證」「我的個人頁」。 */ mine?: boolean };
export function PersonCard({ who, learn, fans, onFans, camera, onCamera, onAvatar, onName, mine }: Props) {
  const hours = !!learn && learn.seconds >= 3600;
  const stats = [
    ...(learn
      ? [
          { label: "學習", value: count(Math.floor(learn.seconds / (hours ? 3600 : 60))), unit: hours ? "時" : "分" },
          { label: "看完", value: count(learn.lessons), unit: "堂" },
          { label: "連續", value: count(learn.streak), unit: "天" },
        ]
      : []),
    ...(learn || fans ? [{ label: "訂閱者", value: count(fans), unit: "位", onPress: onFans }] : []),
  ];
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
      onCamera={onCamera}
      onAvatar={onAvatar}
      onName={onName}
      buttons={
        mine
          ? [
              { label: barcodeName(who.kind), icon: "qr-code", href: "/me/pass", main: true },
              { label: "我的個人頁", icon: "person-circle-outline", href: `/people/${who.code ?? who.id}` },
            ]
          : undefined
      }
    />
  );
}
