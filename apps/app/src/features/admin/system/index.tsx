/** 「系統」這個房間的第一頁：每一款 App 接得好不好、萬一出事有什麼保護、這個房間的每一頁。 */
import { useApi } from "@kit/data";
import { go, openOutside } from "@kit/layers";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Card, Icon, ListRow, Section, type IconName } from "@kit/ui";
import type { HealthPage } from "@shared/ops.ts";
import { canPage, pageOf } from "@shared/pages/index.ts";
import { HEALTH } from "../health/part.ts";
import { ROOM_LOOK } from "../looks.ts";
import { Lamp } from "../parts/lamp.tsx";
import { RoomCards } from "../room-cards.tsx";
import { pagesIn } from "../rooms.ts";
import { AdminScreen } from "../screen.tsx";
import { Hub } from "./hub.tsx";

/** 「萬一出事」：燈從健康看板拿；頁面登記了才會出現。 */
const SAFE: { check: string; page: string; title: string; icon: IconName }[] = [
  { check: "backup", page: "backups", title: "每天備份", icon: "ph-database-fill" },
  { check: "drill", page: "backups", title: "每月真的還原一次", icon: "ph-arrow-counter-clockwise-bold" },
];
/** 要到別人的網站才能做的事（會另外開一頁）。 */
const OUTSIDE: { title: string; sub: string; icon: IconName; url: string }[] = [
  { title: "Cloudflare", sub: "帳單、網址、檔案空間", icon: "ph-cloud-fill", url: "https://dash.cloudflare.com/" },
  { title: "Mux", sub: "影片的帳單", icon: "ph-film-strip-fill", url: "https://dashboard.mux.com/" },
  { title: "LINE 官方帳號", sub: "好友人數、付費方案", icon: "ph-chat-circle-dots-fill", url: "https://manager.line.biz/" },
];
export default function System() {
  const viewer = useViewer();
  const { c } = useTheme();
  const { data, reload } = useApi<HealthPage>(canPage(viewer, "health") ? HEALTH : null, { poll: 60 });
  const look = ROOM_LOOK.system;
  const safe = SAFE.flatMap((s) => {
    const x = data?.checks.find((k) => k.key === s.check);
    const p = canPage(viewer, s.page) ? pageOf(s.page) : undefined;
    return x && p ? [{ ...s, x, href: p.path }] : [];
  });
  return (
    <AdminScreen title="系統" sub="一款壞了，其他照常" onRefresh={reload}>
      {data ? <Hub apps={data.apps} /> : null}
      <RoomCards list={pagesIn("system", viewer).map((p) => ({ key: p.code, title: p.title, hint: p.hint, icon: (p.icon as IconName | undefined) ?? look.on, tint: look.tint, href: p.path }))} />
      {canPage(viewer, "versions") ? (
        <Section title="萬一出事" look="plain">
          <Card gap={0}>
            {safe.map((s) => (
              <ListRow key={s.check} dense line icon={s.icon} iconColor={c.accentText} title={s.title} subtitle={s.x.text} onPress={() => go(s.href)} right={<Lamp state={s.x.state} />} />
            ))}
            <ListRow dense line icon="ph-rocket-launch-fill" iconColor={c.accentText} title="新版壞了" subtitle="上線後盯著 90 分鐘，打不開就自己換回上一版" onPress={() => go("/admin/versions")} right={<Icon name="chevron-forward" size={18} color={c.textMuted} />} />
            <ListRow dense icon="ph-shield-check-fill" iconColor={c.accentText} title="會員中心停了" subtitle="看課、交作業都不受影響，已經登入的人不會被登出" />
          </Card>
        </Section>
      ) : null}
      {canPage(viewer, "cost") ? (
        <Section title="外面的後台" look="plain">
          <Card gap={0}>
            {OUTSIDE.map((x, i) => (
              <ListRow key={x.url} dense line={i < OUTSIDE.length - 1} icon={x.icon} iconColor={c.accentText} title={x.title} subtitle={x.sub} onPress={() => openOutside(x.url)} right={<Icon name="ph-arrow-square-out" size={18} color={c.textMuted} />} />
            ))}
          </Card>
        </Section>
      ) : null}
    </AdminScreen>
  );
}
