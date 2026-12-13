"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const icons: Record<string, ReactNode> = {
  buyer: <path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.2a1 1 0 0 0 1-.8L19 8H6M9 19.5h.01M17 19.5h.01" />,
  supplier: <path d="M3 21V9l6 4V9l6 4V5h4v16zM8 17h2M14 17h2" />,
  financier: <path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />,
  wallet: <path d="M4 7a2 2 0 0 1 2-2h12v4M4 7v10a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2zM16 14h.01" />,
};

const groups = [
  { label: "Workspaces", items: [
    { href: "/", name: "Buyer", icon: "buyer" },
    { href: "/supplier", name: "Supplier", icon: "supplier" },
    { href: "/financier", name: "Financier", icon: "financier" },
  ] },
  { label: "Account", items: [{ href: "/wallet", name: "Wallet", icon: "wallet" }] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="logo"><span className="logo-mark" aria-hidden="true" />Living IOU</div>
        <nav aria-label="Main">
          {groups.map((group) => (
            <div className="nav-group" key={group.label}>
              <p className="nav-label">{group.label}</p>
              {group.items.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link key={item.href} href={item.href} className="nav-link" aria-current={active ? "page" : undefined}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[item.icon]}</svg>
                    {item.name}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <div className="content">{children}</div>
    </div>
  );
}
