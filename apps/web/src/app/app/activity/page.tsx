"use client";

import React, { useMemo } from "react";
import { Download, History, RefreshCw } from "lucide-react";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";
import { buildExplorerTxUrl } from "@/lib/deployments";

export default function AppActivityPage() {
  const {
    activeChainId,
    directStakeActivities,
    onchainActivities,
    onchainLoading,
    refreshOnchainState,
  } = useQapitumApp();

  const mergedActivities = useMemo(() => {
    const all = [...directStakeActivities, ...onchainActivities];
    return all.sort((a, b) => Number(b.blockNumber - a.blockNumber));
  }, [directStakeActivities, onchainActivities]);

  const handleExportAuditLog = () => {
    const json = JSON.stringify(
      mergedActivities,
      (_k, v) => (typeof v === "bigint" ? v.toString() : v),
      2
    );
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "qapitum-onchain-activity.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Onchain Staking & Vault Activity
          </h1>
          <p className="text-sm text-fg-2 mt-1">
            Chronological Robinhood Chain ledger of Steakhouse USDG stakes, redemptions, and ML-DSA-44 authorized vault operations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <GlassButton
            variant="secondary"
            size="sm"
            disabled={onchainLoading}
            onClick={() => void refreshOnchainState()}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${onchainLoading ? "animate-spin" : ""}`} />
            Refresh Logs
          </GlassButton>
          {mergedActivities.length > 0 ? (
            <GlassButton variant="secondary" size="sm" onClick={handleExportAuditLog}>
              <Download className="w-3.5 h-3.5" />
              Export JSON Ledger
            </GlassButton>
          ) : null}
        </div>
      </div>

      {mergedActivities.length === 0 ? (
        <GlassCard tone="elevated" padding="lg" className="text-center py-12 space-y-2">
          <History className="w-7 h-7 text-accent mx-auto" />
          <div className="text-sm font-medium text-fg">No Onchain Events Found</div>
          <p className="text-xs text-fg-3">
            Connect your wallet on Robinhood Chain (4663) and stake USDG on the Stake USDG tab to inspect live onchain transaction receipts here.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {mergedActivities.map((item) => (
            <GlassCard
              key={item.id}
              tone="obsidian"
              padding="md"
              className="space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <GlassBadge tone={item.type === "deposited" ? "mainnet" : "verified"}>
                    {item.type}
                  </GlassBadge>
                  <span className="font-mono text-xs text-fg-3">
                    Block #{item.blockNumber.toString()}
                  </span>
                  {item.nonce !== undefined ? (
                    <span className="font-mono text-xs text-accent">
                      Nonce #{item.nonce.toString()}
                    </span>
                  ) : null}
                </div>
                <HexDataPill
                  label="Tx"
                  value={item.txHash}
                  headChars={10}
                  tailChars={6}
                  href={buildExplorerTxUrl(activeChainId, item.txHash) ?? undefined}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-2">
                <span>{item.summary}</span>
                <span className="font-mono font-medium text-fg">${item.assetsUsdg} USDG</span>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
