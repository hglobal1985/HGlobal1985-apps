import { useState } from "react";
import { useSession } from "@/state/session";
import { Linking, Pressable, View } from "react-native";
import { router } from "expo-router";
import { api, CARD_INTRO_MAX, CARD_LINK_LABEL_MAX, CARD_LINKS_MAX, CARD_PICK_MAX, type MemberCard, type MemberCardLink, type MemberCardMine, type MemberCardView } from "@/api/client";
import { LIST_CARD } from "@/features/courses/compact-row";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { PersonCourseRow, PersonListRow } from "@/features/people/people-rows";
import { shareLink } from "@/lib/share";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Check, ErrorView, Field, Icon, LoadingLadybug, NoticeBox } from "@/ui";
import { UrlField } from "@/ui/paste-button";
import { flashText } from "@/ui/flash-notice";

type PersonList = Parameters<typeof PersonListRow>[0]["l"];

/** 聯絡連結的圖示：依網址猜（LINE、Facebook、Instagram、YouTube），其餘用一般連結圖示。 */
const linkIcon = (url: string) => (/line\.me|lin\.ee/i.test(url) ? "chatbubble-ellipses-outline" : /facebook\.com|fb\.me|fb\.com/i.test(url) ? "logo-facebook" : /instagram\.com/i.test(url) ? "logo-instagram" : /youtube\.com|youtu\.be/i.test(url) ? "logo-youtube" : "link-outline") as "link-outline";

function LinkButtons({ links }: { links: MemberCardLink[] }) {
  const { c } = useTheme();
  if (!links.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      {links.map((l, i) => (
        <Pressable key={`${l.url}${i}`} accessibilityRole="link" accessibilityLabel={`開啟連結：${l.label}`} onPress={() => void Linking.openURL(l.url).catch(() => flashText("打不開這個連結"))} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: minTouch, paddingHorizontal: space.md, borderRadius: minTouch / 2, backgroundColor: c.accent }, pressed && { opacity: 0.8 }]}>
          <Icon name={linkIcon(l.url)} size={20} color={c.textOnAccent} />
          <AppText variant="callout" numberOfLines={1} style={{ color: c.textOnAccent, fontWeight: "800" }}>
            {l.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * 個人名片（杜杜龍 2026-12-12）：顯示在會員個人頁（/TW9475831）資訊卡下方——自我介紹、聯絡連結、主推清單、主推課程。
 * 內容由會員在「我 › 我的名片」自己編排；什麼都沒寫就不顯示。
 */
export function NameCardView({ card, lists }: { card: MemberCardView; /** 這位會員全部的清單（個人頁已經有），主推清單從裡面挑。 */ lists: PersonList[] }) {
  const picked = card.listUrls.map((u) => lists.find((l) => l.url === u)).filter((l): l is PersonList => !!l);
  return (
    <View style={{ gap: space.md }}>
      {card.intro ? <AppText style={{ lineHeight: 24 }}>{card.intro}</AppText> : null}
      <LinkButtons links={card.links} />
      {picked.length || card.courses.length ? (
        <>
          <AppText variant="headline">我的推薦</AppText>
          <Card style={LIST_CARD}>
            {picked.map((l) => (
              <PersonListRow key={l.url} l={l} />
            ))}
            {card.courses.map((x) => (
              <PersonCourseRow key={x.id} course={x} />
            ))}
          </Card>
        </>
      ) : null}
    </View>
  );
}

/** 「我 › 我的名片」：看目前的名片內容、編輯、分享名片網址。 */
export function CardPanel() {
  const { c } = useTheme();
  const { member } = useSession();
  const { data, error, reload } = useApi<MemberCardMine>("/me/card");
  const [edit, setEdit] = useState(false);
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;
  if (!data) return <LoadingLadybug />;
  const { card, options, path } = data;
  const empty = !card.intro && !card.links.length && !card.lists.length && !card.courses.length;
  const titles = [...card.lists.map((id) => options.lists.find((l) => l.id === id)?.title), ...card.courses.map((id) => options.courses.find((x) => x.id === id)?.title)].filter((t): t is string => !!t);
  return (
    <View style={{ gap: space.md }}>
      <NoticeBox text="名片會顯示在你的個人頁最上面，訪客也看得到。可以放自我介紹、聯絡連結、想推薦的清單與課程。" />
      <Card style={{ gap: space.md }}>
        {empty ? <AppText tone="muted">還沒有寫名片。按下面的「編輯名片」開始。</AppText> : null}
        {card.intro ? <AppText style={{ lineHeight: 24 }}>{card.intro}</AppText> : null}
        <LinkButtons links={card.links} />
        {titles.length ? (
          <View style={{ gap: 4 }}>
            <AppText variant="callout" style={{ fontWeight: "800" }}>我的推薦</AppText>
            {titles.map((t, i) => (
              <AppText key={`${t}${i}`} numberOfLines={1} tone="muted">・{t}</AppText>
            ))}
          </View>
        ) : null}
      </Card>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button label="編輯名片" onPress={() => setEdit(true)} fullWidth />
        </View>
        {/* 還沒有會員編號網址時：分享鈕保持顯示、灰色（杜杜龍 2026-12-11：不能用的功能不隱藏）。 */}
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="分享名片" disabled={!path} onPress={() => void shareLink("我的名片", `/${path}`, [`${member?.name || "我"}的名片`]).then((r) => (r === "copied" ? flashText("已複製名片網址") : undefined), () => undefined)} fullWidth />
        </View>
      </View>
      {path ? (
        <Pressable accessibilityRole="link" accessibilityLabel="看別人看到的個人頁" onPress={() => router.push(`/people?code=${encodeURIComponent(path)}&preview=1` as never)}>
          <AppText variant="caption" style={{ color: c.accentText, textAlign: "center", fontWeight: "700" }}>名片網址：learn.hglobal1985.com/{path}</AppText>
        </Pressable>
      ) : (
        <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>還沒有會員編號網址，暫時不能分享；先在會員資料填好會員編號。</AppText>
      )}
      {edit ? <CardEditSheet mine={data} onClose={() => setEdit(false)} onSaved={() => (setEdit(false), reload())} /> : null}
    </View>
  );
}

function CardEditSheet({ mine, onClose, onSaved }: { mine: MemberCardMine; onClose: () => void; onSaved: () => void }) {
  const { c } = useTheme();
  const [v, setV] = useState<MemberCard>(mine.card);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(v) !== JSON.stringify(mine.card);
  const setLink = (i: number, p: Partial<MemberCardLink>) => setV((x) => ({ ...x, links: x.links.map((l, n) => (n === i ? { ...l, ...p } : l)) }));
  const toggle = (key: "lists" | "courses", id: string) =>
    setV((x) => {
      const has = x[key].includes(id);
      if (!has && x[key].length >= CARD_PICK_MAX) return (flashText(`最多選 ${CARD_PICK_MAX} 個`), x);
      return { ...x, [key]: has ? x[key].filter((y) => y !== id) : [...x[key], id] };
    });
  const save = async () => {
    const links = v.links.filter((l) => l.label.trim() || l.url.trim());
    if (links.some((l) => !l.label.trim() || !/^https?:\/\/\S+\.\S+/i.test(l.url.trim()))) return void setError("聯絡連結要填名稱，網址要是 http 或 https 開頭");
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/me/card", { ...v, links });
      flashText("名片已儲存");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const pickBox = (title: string, hint: string, key: "lists" | "courses", opts: { id: string; title: string }[], none: string) => (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout" style={{ fontWeight: "800" }}>{title}（{v[key].length}／{CARD_PICK_MAX}）</AppText>
      <AppText variant="caption" tone="muted">{hint}</AppText>
      {opts.length ? (
        <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingHorizontal: space.sm, maxHeight: 260, overflow: "scroll" as never }}>
          {opts.map((o) => (
            <Check key={o.id} label={o.title} value={v[key].includes(o.id)} onChange={() => toggle(key, o.id)} />
          ))}
        </View>
      ) : (
        <AppText tone="muted">{none}</AppText>
      )}
    </View>
  );
  return (
    <EditSheet title="編輯名片" onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      <Field label="自我介紹" value={v.intro} onChange={(t) => setV((x) => ({ ...x, intro: t.slice(0, CARD_INTRO_MAX) }))} multiline placeholder="例：我是誰、在做什麼、可以怎麼幫助你" hint={`${v.intro.length}／${CARD_INTRO_MAX} 個字`} />
      <View style={{ gap: space.sm }}>
        <AppText variant="callout" style={{ fontWeight: "800" }}>聯絡連結（{v.links.length}／{CARD_LINKS_MAX}）</AppText>
        <AppText variant="caption" tone="muted">放你願意公開的連結，例如 LINE 加好友連結、Facebook、Instagram。訪客也看得到，請不要放不想公開的資料。</AppText>
        {v.links.map((l, i) => (
          <View key={i} style={{ gap: space.xs, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.sm }}>
            <Field label={`連結 ${i + 1} 的名稱`} value={l.label} onChange={(t) => setLink(i, { label: t.slice(0, CARD_LINK_LABEL_MAX) })} placeholder="例：加我 LINE" />
            <UrlField value={l.url} onChange={(t) => setLink(i, { url: t.trim() })} />
            <Button variant="cancel" label="移除這個連結" onPress={() => setV((x) => ({ ...x, links: x.links.filter((_, n) => n !== i) }))} />
          </View>
        ))}
        <Button variant="secondary" label="＋ 新增連結" disabled={v.links.length >= CARD_LINKS_MAX} onPress={() => setV((x) => ({ ...x, links: [...x.links, { label: "", url: "" }] }))} />
      </View>
      {pickBox("主推清單", "從你的「我的最愛」挑幾份放在名片上。", "lists", mine.options.lists, "你還沒有清單；到「我的最愛」建立後就可以選。")}
      {pickBox("主推課程", "從你學過或報名過的課程挑幾門推薦給大家；看的人沒有權限看的課程不會顯示。", "courses", mine.options.courses, "還沒有可以選的課程；學過或報名過的課程會出現在這裡。")}
    </EditSheet>
  );
}
