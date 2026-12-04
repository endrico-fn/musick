import { useEffect, useState } from "react";

/**
 * Delays showing a loading indicator/skeleton by `delayMs` so fast local SQLite reads
 * and warm backend cache hits never flash a 1-frame skeleton before real content paints.
 */
export function useDelayedFlag(active: boolean, delayMs = 110): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setVisible(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);

  return active && visible;
}
