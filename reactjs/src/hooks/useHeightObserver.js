import { useState, useEffect } from "react";

// useHeightObserver(ref, onHeightChange) -> returns current clientHeight
export default function useHeightObserver(ref, onHeightChange) {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const el = ref && ref.current;
    if (!el) return;

    const updateHeight = () => {
      // use getBoundingClientRect for a more reliable measured height
      const rect = el.getBoundingClientRect();
      const h = Math.max(0, Math.round(rect.height));
      setHeight(h);
      if (typeof onHeightChange === "function") onHeightChange(h);
    };

    // Immediate measurement
    updateHeight();

    // Ensure we also react to global window resizes (some layouts don't
    // trigger ResizeObserver on shrink as expected). attachHeightObservers
    // also adds listeners, but add a direct listener here for reliability.
    window.addEventListener("resize", updateHeight);

    const cleanupObservers = attachHeightObservers(el, updateHeight);
    return () => {
      window.removeEventListener("resize", updateHeight);
      if (typeof cleanupObservers === "function") cleanupObservers();
    };
  }, [ref, onHeightChange]);

  return height;
}
// attachHeightObservers.js
// Small utility that attaches either a ResizeObserver (preferred)
// or a MutationObserver + window.resize fallback. Returns a cleanup fn.
export function attachHeightObservers(el, update) {
  const handleWindowResize = () => update();

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // also observe the parent in case the parent's size changes but the
    // element itself doesn't report a ResizeObserver callback in some
    // layouts (flexbox shrink issues)
    const parent = el.parentElement;
    if (parent) ro.observe(parent);
    // also listen to window resize to cover layout changes that sometimes
    // don't trigger ResizeObserver callbacks on shrink in certain browsers/layouts
    window.addEventListener("resize", handleWindowResize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", handleWindowResize);
    };
  }

  window.addEventListener("resize", handleWindowResize);
  const mo = new MutationObserver(update);
  mo.observe(el, { childList: true, subtree: true, attributes: true });
  return () => {
    window.removeEventListener("resize", handleWindowResize);
    mo.disconnect();
  };
}
