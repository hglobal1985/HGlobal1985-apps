/** 留言框放在上拉面板裡時，由面板在關掉之前問（放在一般頁面時由頁面問，這裡是 null）。 */
import { createContext } from "react";

export type Ask = () => Promise<boolean>;
export const LeaveGuard = createContext<((id: string, ask: Ask | null) => void) | null>(null);
