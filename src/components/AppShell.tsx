"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Globe2, LayoutGrid, Plus, Settings, Sparkles } from "lucide-react";
import { useData } from "@/store/data";
import { Avatar } from "./JourneyCard";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutGrid },
  { href: "/journeys", label: "Journeys", icon: Globe2 },
  { href: "/recap", label: "Recap", icon: Sparkles },
  { href: "/stats", label: "Statistics", icon: BarChart3 },
];

function active(path: string, href: string) {
  if (href === "/") return path === "/";
  if (href === "/journeys") return path === "/journeys" || (path.startsWith("/journeys/") && path !== "/journeys/new");
  return path.startsWith(href);
}

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 text-brand" aria-label="Wayline home">
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 18c3-8 6-11 9-6s6 2 9-6" />
        <circle cx="3" cy="18" r="1.2" fill="currentColor" />
        <circle cx="21" cy="6" r="1.2" fill="currentColor" />
      </svg>
      <span className="text-xl font-black uppercase tracking-tight">Wayline</span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const user = useData((s) => s.user);
  const studio = /^\/journeys\/(?!new)[^/]+/.test(path);
  if (path.startsWith("/share/")) return <>{children}</>;
  if (studio) return <main className="min-h-dvh">{children}</main>;
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className="mx-auto flex h-[60px] max-w-[1240px] items-center gap-8 px-4 md:px-6">
          <Logo />
          <nav className="hidden h-full items-stretch gap-1 md:flex">
            {NAV.map(({ href, label }) => {
              const on = active(path, href);
              return (
                <Link key={href} href={href} aria-current={on ? "page" : undefined}
                  className={`flex items-center border-b-2 px-3 text-[15px] transition ${on ? "border-brand text-ink" : "border-transparent text-ink/75 hover:text-ink"}`}>
                  {label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link href="/journeys/new" className="btn-primary hidden h-9 sm:inline-flex"><Plus className="size-4" /> New journey</Link>
            <Link href="/settings" className="flex items-center gap-2 rounded-full p-0.5 hover:bg-ink/[0.04]" aria-label="Account settings">
              <Avatar user={user} size={34} />
            </Link>
            <Link href="/settings" className="hidden text-ink/60 hover:text-ink md:block" aria-label="Settings"><Settings className="size-5" /></Link>
          </div>
        </div>
      </header>
      <main className="pb-20 md:pb-0">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-line bg-white px-1 pb-[env(safe-area-inset-bottom)] md:hidden">
        {[...NAV.slice(0, 2), { href: "/journeys/new", label: "Create", icon: Plus }, ...NAV.slice(2)].map(({ href, label, icon: Icon }) => {
          const on = href === "/journeys/new" ? path === href : active(path, href);
          return (
            <Link key={href} href={href} className={`flex flex-1 flex-col items-center gap-0.5 py-2.5 text-[10px] ${on ? "text-brand" : "text-ink/60"}`}>
              <Icon className="size-5" />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
