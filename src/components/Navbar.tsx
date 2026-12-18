"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Box, BarChart3, Info, Layers } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: Box },
  { href: "/app", label: "Workspace", icon: Layers },
  { href: "/dashboard", label: "Evaluation", icon: BarChart3 },
  { href: "/about", label: "Pipeline & Ethics", icon: Info },
];

export default function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-sm px-4 sm:px-6 flex items-center justify-between">
      <Link href="/" className="flex items-center gap-2.5">
        <div className="h-8 w-8 rounded-lg bg-[#1e3a5f] text-white flex items-center justify-center shadow-sm">
          <Box className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <span className="font-bold text-slate-900 tracking-tight text-sm sm:text-base">
            Blueprint3D AI
          </span>
          <span className="hidden md:inline-block ml-2 text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
            Hybrid CV + Vision
          </span>
        </div>
      </Link>

      <nav className="flex items-center gap-1 sm:gap-2">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                active
                  ? "bg-[#1e3a5f] text-white"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
