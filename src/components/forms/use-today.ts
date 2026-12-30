"use client";

import { useEffect, useState } from "react";

/**
 * Today's date (and an offset) as YYYY-MM-DD, available after mount only.
 * Pages are prerendered, so a client component may not read the clock while
 * rendering; date inputs get their min/max a moment later. The server re-checks
 * every date anyway.
 */
export function useToday(plusDays = 0): { today: string; later: string } {
  const [v, setV] = useState({ today: "", later: "" });
  useEffect(() => {
    const now = Date.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the clock after hydration
    setV({ today: new Date(now).toISOString().slice(0, 10), later: new Date(now + plusDays * 86_400_000).toISOString().slice(0, 10) });
  }, [plusDays]);
  return v;
}
