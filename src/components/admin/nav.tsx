"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin">
      <ul className="flex flex-wrap gap-x-1">
        {links.map((l) => {
          const current = l.href === "/admin" ? path === "/admin" : path.startsWith(l.href);
          return (
            <li key={l.href}>
              <Link href={l.href} prefetch={false} aria-current={current ? "page" : undefined} className={`inline-flex min-h-11 items-center border-b-2 px-3 text-sm ${current ? "border-helios-yellow text-bone" : "border-transparent text-steel hover:text-bone"}`}>
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
