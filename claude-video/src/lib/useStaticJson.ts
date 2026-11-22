import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";

const pending = new Map<string, Promise<unknown>>();
const loaded = new Map<string, unknown>();

/** Loads a JSON file under public/ once per path and holds the render until it is there. `hint` says how to create it.
 *  A null src loads nothing (an optional file the scene doesn't use). */
export const useStaticJson = <T>(src: string | null, hint: string): T | null => {
  // Already loaded (later scenes) → use it in the first render, so no frame is drawn without it.
  const [data, setData] = useState<T | null>(() => (src ? ((loaded.get(src) as T) ?? null) : null));
  const [handle] = useState(() => (data || !src ? null : delayRender(`load ${src}`)));
  useEffect(() => {
    if (handle === null || !src) return;
    let p = pending.get(src);
    if (!p) {
      p = fetch(staticFile(src)).then((r) => {
        if (!r.ok) throw new Error(`${src} not found — ${hint}`);
        return r.json();
      });
      pending.set(src, p);
    }
    p.then((d) => {
      loaded.set(src, d);
      setData(d as T);
      continueRender(handle);
    }).catch((e) => cancelRender(e));
  }, [src, handle, hint]);
  return data;
};
