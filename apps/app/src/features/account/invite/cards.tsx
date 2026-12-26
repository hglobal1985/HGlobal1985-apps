/** 邀請卡：先幫朋友把名字、中心、獎銜填好，他打開登入就能用。中心和獎銜一樣要有人按過才算。 */
import { useRef, useState } from "react";
import { View } from "react-native";
import { api, errorText, put, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { Avatar, Button, ErrorView, flashText, Fold, FormBlock, ListRow, personHref, SkeletonRows } from "@kit/ui";
import type { InviteCard } from "@shared/id-api.ts";
import { joinPath } from "@shared/invite.ts";
import { agoText } from "@shared/time.ts";
import { ShareSheet } from "@/features/share/share-button.tsx";
import { useForm } from "../data.ts";
import { CardSheet } from "./card-sheet.tsx";
import { cardFills, cardState, cardText, cardTitle } from "./say.ts";

const PATH = "/id/me/cards";
export function Cards() {
  const { data, fail, reload } = useApi<{ cards: InviteCard[] }>(PATH);
  const form = useForm().data;
  const [making, setMaking] = useState(false);
  const [show, setShow] = useState<InviteCard | null>(null);
  /** 剛做好的那一張：等填寫的面板收掉，再打開分享。 */
  const made = useRef<InviteCard | null>(null);
  const row = (card: InviteCard, i: number, list: InviteCard[]) => (
    <ListRow
      key={card.id}
      icon="mail-outline"
      title={card.name ?? "沒有指定名字"}
      subtitle={form ? cardFills(form, card) || undefined : undefined}
      note={[cardState(card), card.note].filter(Boolean).join("・")}
      onPress={() => setShow(card)}
      line={i < list.length - 1}
    />
  );
  const alive = data?.cards.filter((x) => x.alive) ?? [];
  const old = data?.cards.filter((x) => !x.alive) ?? [];
  return (
    <FormBlock title="邀請卡" hint="先幫朋友把名字、中心、獎銜填好，他打開登入就能用。中心和獎銜一樣要有人按過才算。">
      {data ? alive.length ? <View>{alive.map(row)}</View> : null : fail ? <ErrorView compact fail={fail} onRetry={reload} /> : <SkeletonRows count={2} />}
      <Button variant="secondary" icon="add" fullWidth label="做一張邀請卡" onPress={() => setMaking(true)} />
      {old.length ? (
        <Fold title="用過的、過期的" count={old.length}>
          <View>{old.map(row)}</View>
        </Fold>
      ) : null}
      {making ? (
        <CardSheet
          onMade={(card, cards) => {
            made.current = card;
            put(PATH, { cards });
          }}
          onClose={() => {
            setMaking(false);
            setShow(made.current);
            made.current = null;
          }}
        />
      ) : null}
      {show ? <CardView card={data?.cards.find((x) => x.id === show.id) ?? show} onClose={() => setShow(null)} /> : null}
    </FormBlock>
  );
}

function CardView({ card, onClose }: { card: InviteCard; onClose: () => void }) {
  const by = useViewer()?.name ?? "";
  const stop = async () => {
    try {
      put(PATH, await api<{ cards: InviteCard[] }>("POST", "/id/me/cards/end", { id: card.id }));
      flashText("這張邀請卡不能再用了");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  const people = (card.people ?? []).map((p, i, all) => (
    <ListRow key={p.id} leading={<Avatar name={p.name} src={p.avatar} size={40} />} title={p.name} subtitle={`${agoText(p.at)}用這張註冊`} href={personHref(p)} dense line={i < all.length - 1} />
  ));
  return (
    <ShareSheet title={cardTitle(card)} url={joinPath(card.id)} say={(_t, url) => cardText(card, by, url)} onClose={onClose}>
      {people.length ? <View>{people}</View> : null}
      {card.alive ? <Button variant="danger" fullWidth label="停用這張邀請卡" onPress={() => void stop()} /> : null}
    </ShareSheet>
  );
}
