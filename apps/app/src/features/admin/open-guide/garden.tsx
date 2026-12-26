/** 手機 App 版：引導頁是網頁才有的，請用瀏覽器看。 */
import { EmptyState } from "@kit/ui";

export const Garden = (_: { garden: string; look: "light" | "dark" }) => <EmptyState icon="globe-outline" title="請用瀏覽器打開後台來看" />;
