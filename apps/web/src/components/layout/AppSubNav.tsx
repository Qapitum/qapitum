"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KeyRound, Lock, ShieldCheck, Wallet } from "lucide-react";
import { GlassBadge, GlassButton } from "@qapitum/ui";
import { useQapitumApp, type AppEnvironmentMode } from "@/context/QapitumAppContext";
import { TxStatusBanner } from "@/components/wallet/TxStatusBanner";

const APP_TABS = [
  { href: "/app", label: "Overview" },
  { href: "/app/strategies", label: "Strategies" },
  { href: "/app/deposit", label: "Deposit USDG" },
  { href: "/app/withdraw", label: "PQ Withdraw" },
  { href: "/app/security", label: "PQ Keys & Backup" },
  { href: "/app/activity", label: "Activity Log" }
];

const MODES: Array<{ id: AppEnvironmentMode; label: string }> = [
  { id: "onchain", label: "Onchain" },
  { id: "demo", label: "Demo" },
  { id: "mainnet-read-only", label: "Mainnet Read" }
];

function shortAddr(a: string): string {
  return `${a.slice(0, 6)}...${a.slice(-4)}`;
}

export function AppSubNav() {
  const pathname = usePathname();
  const {
    mode,
    setMode,
    isWalletConnected,
    walletAddress,
    walletChainId,
    setConnectModalOpen,
    deploymentConfig,
    statuses,
    lockActivePqKey
  } = useQapitumApp();

  const noteText =
    mode === "demo"
      ? "Simulated Demo mode: balances are illustrative and isolated in your browser. ML-DSA-44 key generation and signature verification are real."
      : mode === "mainnet-read-only"
        ? "Robinhood Chain Mainnet (4663) read-only mode. Live Morpho telemetry is active; deposits and vault deployments remain locked until audits pass."
        : deploymentConfig.factoryAddress
          ? `Connected target: ${deploymentConfig.chainName} (${deploymentConfig.chainId}). Vault factory ${shortAddr(deploymentConfig.factoryAddress)} active.`
          : `${deploymentConfig.chainName} (${deploymentConfig.chainId}): Qapitum contracts are not yet configured on this endpoint. Configure a local Anvil or Testnet factory in Wallet Settings, or use Demo mode.`;

  return (
    <div className="mb-8 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between rounded-[10px] border border-line bg-surface px-4 py-3">
        <p className="text-[13px] leading-relaxed text-fg-2 max-w-2xl">{noteText}</p>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <GlassButton
            variant={isWalletConnected ? "secondary" : "primary"}
            size="sm"
            onClick={() => setConnectModalOpen(true)}
          >
            <Wallet className="w-3.5 h-3.5" />
            {isWalletConnected && walletAddress ? (
              <span className="font-mono text-xs">
                {shortAddr(walletAddress)}
                {walletChainId ? ` (${walletChainId})` : ""}
              </span>
            ) : (
              "Connect Wallet"
            )}
          </GlassButton>

          {statuses.localSigningKeyUnlocked ? (
            <button
              type="button"
              onClick={lockActivePqKey}
              title="Zeroize in-memory ML-DSA-44 secret key"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] border border-accent/35 bg-accent-soft text-accent text-[12px] font-medium cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              PQ Key Unlocked
            </button>
          ) : statuses.lockedBackupAvailableForVault ? (
            <Link href="/app/security">
              <GlassBadge tone="amber">
                <Lock className="w-3 h-3" />
                Encrypted Key Locked
              </GlassBadge>
            </Link>
          ) : (
            <GlassBadge tone="neutral">
              <KeyRound className="w-3 h-3" />
              No PQ Key Unlocked
            </GlassBadge>
          )}

          <div
            role="group"
            aria-label="Environment"
            className="inline-flex rounded-[8px] border border-line bg-sunken p-0.5"
          >
            {MODES.map((m) => {
              const active = mode === m.id || (m.id === "onchain" && mode === "testnet");
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  aria-pressed={active}
                  className={`h-8 px-3 rounded-[6px] text-[12.5px] transition-colors cursor-pointer ${
                    active
                      ? "bg-surface text-fg shadow-[0_0_0_1px_var(--qp-line)] font-medium"
                      : "text-fg-3 hover:text-fg"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <TxStatusBanner />

      <nav aria-label="Earn vault navigation" className="overflow-x-auto border-b border-line">
        <div className="flex items-center gap-7">
          {APP_TABS.map((tab) => {
            const active =
              tab.href === "/app"
                ? pathname === "/app" || pathname === "/app/"
                : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`relative h-11 inline-flex items-center text-[14.5px] whitespace-nowrap transition-colors ${
                  active ? "text-fg font-medium" : "text-fg-3 hover:text-fg"
                }`}
              >
                {tab.label}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 right-0 -bottom-px h-[2px] ${
                    active ? "bg-fg" : "bg-transparent"
                  }`}
                />
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
