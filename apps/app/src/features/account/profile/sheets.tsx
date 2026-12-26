/** 按了哪一列，就打開哪一個面板。open＝欄位的鍵，或 avatar、who、couple、member_number。 */
import type { FormView, ProfileView } from "@shared/id-api.ts";
import AvatarSheet from "../avatar-sheet.tsx";
import { CoupleSheet } from "./couple-sheet.tsx";
import { FieldSheet } from "./field-sheet.tsx";
import { NumbersSheet } from "./numbers-sheet.tsx";
import { rowsOf } from "./rows.ts";
import { WhoSheet } from "./who-sheet.tsx";

type Props = { open: string | null; profile: ProfileView; form: FormView; onOpen: (key: string) => void; onClose: () => void };
export function Sheet({ open, profile, form, onOpen, onClose }: Props) {
  if (!open) return null;
  if (open === "who") return <WhoSheet profile={profile} form={form} onClose={onClose} />;
  if (open === "avatar") return <AvatarSheet who={{ name: profile.name, avatar: profile.avatar, ...(profile.avatarFrom === "upload" ? { own: true } : {}) }} onClose={onClose} />;
  if (open === "couple") return <CoupleSheet profile={profile} onClose={onClose} onNumbers={() => onOpen("member_number")} />;
  if (open === "member_number") return profile.identity === "non_amway" ? null : <NumbersSheet profile={profile} form={form} onClose={onClose} />;
  const block = form.blocks.find((b) => rowsOf(form, profile, b.key).some((r) => r.keys.includes(open)));
  const row = block && rowsOf(form, profile, block.key).find((r) => r.keys.includes(open));
  // 網址帶的欄位已經停用，或他這種身分沒有：當成沒帶
  if (!row) return null;
  // 標題和第一欄的名稱一樣時（只改一欄）就寫它是哪一區的，不要同一句寫兩次
  const same = form.fields.find((f) => f.key === row.key)?.label === row.label;
  const title = same ? block.label.replace(/（.*）$/, "") : row.label;
  return <FieldSheet key={open} keys={row.keys} title={title} profile={profile} form={form} onClose={onClose} />;
}
