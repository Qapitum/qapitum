"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GlassBadge, GlassButton } from "@qapitum/ui";
import { useQapitumApp } from "@/context/QapitumAppContext";

const APP_LINKS = [
  { href: "/app", label: "Overview" },
  { href: "/app/deposit", label: "Stake USDG" },
  { href: "/app/withdraw", label: "Withdraw" },
  { href: "/app/strategies", label: "Yield Strategy" },
  { href: "/app/security", label: "PQ Keys & Backup" },
  { href: "/app/activity", label: "Activity" },
];

export function AppSubNav() {
  const pathname = usePathname();
  const {
    deploymentConfig,
    isWalletConnected,
    walletChainId,
    switchToRobinhoodChain,
    pqKeyPair,
    backupConfirmed,
    backupEnvelope,
    liveTelemetry,
  } = useQapitumApp();

  const apyLabel =
    liveTelemetry?.netApyPercent !== null && liveTelemetry?.netApyPercent !== undefined
      ? `Steakhouse USDG · ${liveTelemetry.netApyPercent.toFixed(2)}% Net APY`
      : "Steakhouse USDG · Live Pool";

  return (
    <div className="mb-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <GlassBadge tone="mainnet">{deploymentConfig.shortLabel}</GlassBadge>
          <GlassBadge tone="verified">{apyLabel}</GlassBadge>
          {pqKeyPair ? (
            <GlassBadge tone={backupConfirmed ? "mainnet" : "amber"}>
              {backupConfirmed ? "ML-DSA-44 Key Ready" : "Verify Encrypted Backup"}
            </GlassBadge>
          ) : backupEnvelope ? (
            <GlassBadge tone="neutral">Encrypted PQ Key Stored</GlassBadge>
          ) : null}
        </div>

        {isWalletConnected && walletChainId !== 4663 ? (
          <GlassButton
            size="sm"
            variant="primary"
            onClick={() => void switchToRobinhoodChain()}
          >
            Switch Wallet to Robinhood Chain (4663)
          </GlassButton>
        ) : null}
      </div>

      <nav
        aria-label="Application navigation"
        className="flex items-center gap-1 overflow-x-auto border-b border-line"
      >
        {APP_LINKS.map((link) => {
          const normalizedPath =
            pathname.length > 1 && pathname.endsWith("/")
              ? pathname.slice(0, -1)
              : pathname;
          const active =
            link.href === "/app"
              ? normalizedPath === "/app"
              : normalizedPath.startsWith(link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-[13.5px] font-medium transition-colors ${
                active
                  ? "border-accent text-fg"
                  : "border-transparent text-fg-3 hover:border-line-strong hover:text-fg"
              }`}
            >
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
