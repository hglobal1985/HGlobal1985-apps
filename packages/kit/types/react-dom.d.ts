/** 只用到這兩個功能，不為它們多裝一個型別套件。 */
declare module "react-dom" {
  import type { ReactNode, ReactPortal } from "react";
  export function createPortal(children: ReactNode, container: Element, key?: string | null): ReactPortal;
  export function flushSync<T>(fn: () => T): T;
}
