/** 網址問號後面的（?3 這種沒有值的也要）。 */
import { useGlobalSearchParams } from "expo-router";

export function useSearch(): string {
  const { path: _path, ...rest } = useGlobalSearchParams<Record<string, string>>();
  return Object.entries(rest).map(([k, v]) => (v ? `${encodeURIComponent(k)}=${encodeURIComponent(v)}` : encodeURIComponent(k))).join("&");
}
