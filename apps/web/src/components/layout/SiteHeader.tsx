"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Wallet, X } from "lucide-react";
import { QapitumWordmark } from "@qapitum/ui";
import { useQapitumApp } from "@/context/QapitumAppContext";

const NAV_LINKS = [
  { href: "/protocol", label: "Protocol" },
  { href: "/security", label: "Security" },
  { href: "/transparency", label: "Transparency" },
  { href: "/docs", label: "Docs" }
];

const OVERLAY_ROUTES = new Set(["/", "/protocol", "/security", "/transparency"]);

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}...${a.slice(-4)}`;
}

export function SiteHeader() {
  const rawPathname = usePathname();
  const pathname = rawPathname.replace(/\/+$/, "") || "/";
  const { isWalletConnected, walletAddress, walletChainId, setConnectModalOpen } = useQapitumApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const inApp = pathname === "/app" || pathname.startsWith("/app/");
  const overlay = OVERLAY_ROUTES.has(pathname);
  const transparent = overlay && !scrolled && !mobileOpen;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`qp-theme-dark sticky top-0 z-50 border-b transition-[background-color,border-color] duration-300 ${
        overlay ? "-mb-[77px]" : ""
      } ${transparent ? "bg-transparent border-transparent" : "bg-ink border-line"}`}
    >
      <div className="qp-container h-[76px] flex items-center justify-between gap-6">
        <Link href="/" aria-label="Qapitum home" className="shrink-0">
          <QapitumWordmark markSize={32} />
        </Link>

        <nav className="hidden md:flex items-center gap-8 ml-auto" aria-label="Primary navigation">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`text-[14.5px] transition-colors ${active ? "text-porcelain" : "text-porcelain/80 hover:text-porcelain"}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:block">
          {inApp ? (
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="qp-btn-primary inline-flex items-center gap-2 h-10 px-4.5 rounded-[9px] text-[14px] font-medium cursor-pointer"
            >
              <Wallet className="w-4 h-4" />
              {isWalletConnected && walletAddress ? (
                <span className="font-mono text-[13px]">
                  {shortAddr(walletAddress)}
                  {walletChainId ? ` · ${walletChainId}` : ""}
                </span>
              ) : (
                "Connect Wallet"
              )}
            </button>
          ) : (
            <Link
              href="/app"
              className="qp-btn-primary inline-flex items-center h-10 px-4.5 rounded-[9px] text-[14px] font-medium"
            >
              Start earning
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          className="md:hidden -mr-2 p-2 text-fg"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen ? (
        <div className="md:hidden border-t border-line">
          <div className="qp-container py-4 flex flex-col">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="py-3 text-[17px] text-fg border-b border-line last:border-b-0"
              >
                {item.label}
              </Link>
            ))}
            {inApp ? (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setConnectModalOpen(true);
                }}
                className="qp-btn-primary mt-4 inline-flex items-center justify-center gap-2 h-11 rounded-[9px] text-[15px] font-medium cursor-pointer"
              >
                <Wallet className="w-4 h-4" />
                {isWalletConnected && walletAddress ? shortAddr(walletAddress) : "Connect Wallet"}
              </button>
            ) : (
              <Link
                href="/app"
                onClick={() => setMobileOpen(false)}
                className="qp-btn-primary mt-4 inline-flex items-center justify-center h-11 rounded-[9px] text-[15px] font-medium"
              >
                Start earning
              </Link>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
