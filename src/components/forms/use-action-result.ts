"use client";

import { useState } from "react";

/**
 * Run `onNew` once for each new result object a server action returns, during
 * render (React's "adjust state when a prop changes" pattern), instead of in an
 * effect. Use it for state updates such as jumping back to the step with an error.
 * Navigation and other outside effects still belong in useEffect.
 */
export function useOnActionResult<T>(result: T, onNew: (r: T) => void) {
  const [seen, setSeen] = useState(result);
  if (result !== seen) {
    setSeen(result);
    onNew(result);
  }
}
