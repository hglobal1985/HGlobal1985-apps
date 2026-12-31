/** 停在原本的地方：手機 App 本來就停在原處，不用做事。網頁版是 stay.web.ts。 */
import { useState } from "react";
import type { Spot } from "./stay-book.ts";

export const useStay = <T,>(_name: string, first: T): [T, (v: T | ((old: T) => T)) => void] => useState<T>(first);
export const keepStay = (_name: string, _get: () => unknown): (() => void) => () => undefined;
export const takeStay = <T,>(_name: string): T | null => null;
export const breakStay = (): void => undefined;
export const cameBack = (): boolean => false;
export const onward = (): void => undefined;
export const noteStay = (): void => undefined;
export const forgetStay = (_all = false): void => undefined;
export const spotNow = (): Spot | null => null;
export const reopen = (spot: Spot, open: (href: string) => void, _after?: string): void => open(spot.href);
