"use client";

import { useEffect, useState } from "react";
import { cn } from "cn";

/** Sticky, horizontally scrollable jump links for the spec groups, highlighting the one in view. */
export function SpecGroupNav({ groups }: { groups: { key: string; title: string }[] }) {
  const [active, setActive] = useState(groups[0]?.key);

  useEffect(() => {
    const els = groups.map((g) => document.getElementById(g.key)).filter((e): e is HTMLElement => Boolean(e));
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "-140px 0px -55% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [groups]);

  return (
    <nav aria-label="Spec groups" className="sticky top-16 z-30 -mx-4 border-b border-graphite bg-asphalt/95 px-4 backdrop-blur md:-mx-6 md:px-6">
      <ul className="flex gap-1 overflow-x-auto py-2 [scrollbar-width:none]">
        {groups.map((g) => (
          <li key={g.key} className="shrink-0">
            <a
              href={`#${g.key}`}
              aria-current={active === g.key ? "true" : undefined}
              className={cn(
                "hud-label inline-flex min-h-10 items-center px-3 transition-colors",
                active === g.key ? "bg-helios-yellow text-asphalt" : "text-steel hover:text-bone",
              )}
            >
              {g.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
