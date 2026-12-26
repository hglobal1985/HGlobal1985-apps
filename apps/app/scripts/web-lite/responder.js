/**
 * 「拖、滑」的手勢系統的門口。每一個元件都會來登記，可是大多數畫面沒有東西要拖：
 * 先記在這裡，等第一個真的要拖的元件到了（responder-on.js）才接上原廠那一套，第一包就不用帶著它。
 */
import { useEffect, useRef } from "react";

let real = null;
let count = 0;
const waiting = new Map();
/** 手勢系統到了：先前登記的一次補上。 */
export function plug(system) {
  if (real) return;
  real = system;
  real.attachListeners();
  for (const [id, [ref, config]] of waiting) if (ref.current) real.addNode(id, ref.current, config);
  waiting.clear();
}
const wants = (c) =>
  (c.onMoveShouldSetResponder ?? c.onMoveShouldSetResponderCapture ?? c.onStartShouldSetResponder ?? c.onStartShouldSetResponderCapture ??
    c.onScrollShouldSetResponder ?? c.onScrollShouldSetResponderCapture ?? c.onSelectionChangeShouldSetResponder ?? c.onSelectionChangeShouldSetResponderCapture) != null;
export default function useResponderEvents(ref, config = {}) {
  const id = useRef(0);
  const out = () => {
    if (!id.current) return;
    waiting.delete(id.current);
    real?.removeNode(id.current);
    id.current = 0;
  };
  useEffect(() => out, []);
  useEffect(() => {
    if (!wants(config)) return out();
    id.current ||= ++count;
    if (real) real.addNode(id.current, ref.current, config);
    else waiting.set(id.current, [ref, config]);
  }, [config, ref]);
}
