/** 課程封面和播放中的影片上面的「編輯」：按了停在剛剛看到的那一堂。樣子看 share/edit-key.tsx。 */
import { EditKey } from "@/features/share/edit-key.tsx";
import { goEdit } from "./edit.ts";

export const EditCourse = ({ href }: { href: string }) => <EditKey label="編輯這門課" onPress={() => goEdit(href)} />;
