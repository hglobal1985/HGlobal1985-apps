/** 只用到這一個功能，不為它多裝一個型別套件。 */
declare module "react-dom" {
  import type { ReactNode, ReactPortal } from "react";
  export function createPortal(children: ReactNode, container: Element, key?: string | null): ReactPortal;
}
