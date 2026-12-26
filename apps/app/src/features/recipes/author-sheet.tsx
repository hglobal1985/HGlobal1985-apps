/** 更換上傳者（總部）：找一位會員，按了就換。 */
import { api, errorText } from "@kit/data";
import { BottomSheet, flashText, undoBar, type UndoInfo } from "@kit/ui";
import { PersonPick } from "@/features/admin/parts/person-pick.tsx";
import { freshRecipes } from "./say.ts";

export default function AuthorSheet({ url, onClose }: { url: string; onClose: () => void }) {
  const pick = async (member: string) => {
    try {
      const r = await api<{ undo: UndoInfo }>("PUT", `${url}/author`, { member });
      onClose();
      await freshRecipes();
      undoBar(r.undo, freshRecipes);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <BottomSheet title="更換上傳者" subtitle="食譜上會顯示他的名字和中心" tall onClose={onClose}>
      <PersonPick autoFocus onPick={(p) => void pick(p.id)} />
    </BottomSheet>
  );
}
