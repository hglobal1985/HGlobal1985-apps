/** 舊版登入（手機 App 版）：App 還沒上架過，沒有舊的登入要接。網頁版是 old.web.ts。 */
import { Linking } from "react-native";

export type OldLogin = { refreshToken?: string; accessToken?: string };
export const hasOldLogin = (): boolean => false;
export const readOldLogin = async (): Promise<OldLogin | null> => null;
export const lastProviderSaved = (): string | null => null;
export const oneAtATime = <T>(_name: string, fn: () => Promise<T>): Promise<T> => fn();
export const wasMember = (): boolean => false;
export const goAway = (url: string): void => void Linking.openURL(url);
export const herePath = (): string => "/";
