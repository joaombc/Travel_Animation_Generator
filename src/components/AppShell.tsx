"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Compass, Globe2, LayoutGrid, Plus, Settings, Sparkles } from "lucide-react";
import { motion } from "framer-motion";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutGrid },
  { href: "/journeys", label: "My Journeys", icon: Globe2 },
  { href: "/journeys/new", label: "Create", icon: Plus },
  { href: "/recap", label: "Annual Recap", icon: Sparkles },
  { href: "/stats", label: "Statistics", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

function active(path: string, href: string) {
  if (href === "/") return path === "/";
  if (href === "/journeys") return path === "/journeys" || (path.startsWith("/journeys/") && path !== "/journeys/new");
  return path.startsWith(href);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const studio = /^\/journeys\/(?!new)[^/]+/.test(path);
  if (path.startsWith("/share/")) return <>{children}</>;
  return (
    <div className="flex min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[76px] flex-col items-center border-r border-white/[0.06] bg-[#05070b]/90 py-5 backdrop-blur md:flex">
        <Link href="/" className="mb-8 grid size-10 place-items-center rounded-xl bg-gradient-to-br from-gold to-[#e0873a] text-black shadow-[0_0_30px_-6px_#f5c46b]" aria-label="Wayline home">
          <Compass className="size-5" strokeWidth={2.2} />
        </Link>
        <nav className="flex flex-1 flex-col gap-1.5">
          {NAV.map(({ href, label, icon: Icon }) => {
            const on = active(path, href);
            return (
              <Link key={href} href={href} className="group relative flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[10px] font-medium text-white/50 transition hover:text-white" aria-current={on ? "page" : undefined}>
                {on && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-white/[0.07]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <Icon className={`relative size-5 ${on ? "text-gold" : ""}`} />
                <span className={`relative leading-tight ${on ? "text-white" : ""}`}>{label.split(" ").pop()}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
      <nav className={`fixed inset-x-0 bottom-0 z-40 ${studio ? "hidden" : "flex"} justify-around border-t border-white/[0.06] bg-[#05070b]/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden`}>
        {NAV.filter((n) => n.href !== "/settings").map(({ href, label, icon: Icon }) => {
          const on = active(path, href);
          return (
            <Link key={href} href={href} className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] ${on ? "text-gold" : "text-white/50"}`}>
              <Icon className="size-5" />
              {label.split(" ").pop()}
            </Link>
          );
        })}
      </nav>
      <main className={`min-w-0 flex-1 md:pl-[76px] ${studio ? "" : "pb-20 md:pb-0"}`}>{children}</main>
    </div>
  );
}
