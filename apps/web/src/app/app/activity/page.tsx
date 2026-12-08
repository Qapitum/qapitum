"use client";

import React from "react";
import { Download, History, RefreshCw } from "lucide-react";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";
import { buildExplorerTxUrl } from "@/lib/deployments";

export default function AppActivityPage() {
  const { mode, activeChainId, demoVault, onchainActivities, onchainLoading, refreshOnchainState } =
    useQapitumApp();

  const isDemo = mode === "demo";
  const demoEntries = demoVault?.activities ?? [];

  const handleExportAuditLog = () => {
    const payload = isDemo ? demoEntries : onchainActivities;
    const json = JSON.stringify(
      payload,
      (_k, v) => (typeof v === "bigint" ? v.toString() : v),
      2
    );
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "qapitum-vault-audit-log.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasEntries = isDemo ? demoEntries.length > 0 : onchainActivities.length > 0;

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Vault Cryptographic Audit Log
          </h1>
          <p className="text-sm text-fg-2 mt-1">
            Chronological ledger of vault deposits, Morpho share accruals, ML-DSA-44 exit
            authorizations, and realized fee accounting.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isDemo ? (
            <GlassButton
              variant="secondary"
              size="sm"
              disabled={onchainLoading}
              onClick={() => void refreshOnchainState()}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${onchainLoading ? "animate-spin" : ""}`} />
              Refresh Logs
            </GlassButton>
          ) : null}
          {hasEntries ? (
            <GlassButton variant="secondary" size="sm" onClick={handleExportAuditLog}>
              <Download className="w-3.5 h-3.5" />
              Export JSON Ledger
            </GlassButton>
          ) : null}
        </div>
      </div>

      {!hasEntries ? (
        <GlassCard tone="elevated" padding="lg" className="text-center py-12 space-y-2">
          <History className="w-7 h-7 text-accent mx-auto" />
          <div className="text-sm font-medium text-fg">No Vault Events Recorded Yet</div>
          <p className="text-xs text-fg-3">
            {isDemo
              ? "Initialize your local ML-DSA-44 vault on the Overview tab to begin logging simulated events."
              : "Deploy or load a personal QapitumVault onchain to inspect live contract event logs."}
          </p>
        </GlassCard>
      ) : isDemo ? (
        <div className="space-y-3">
          {demoEntries.map((entry) => (
            <GlassCard key={entry.id} tone="obsidian" padding="md" className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <GlassBadge
                    tone={
                      entry.type === "withdrawn" || entry.type === "pq_key_rotated"
                        ? "verified"
                        : entry.type === "yield_accrued"
                          ? "amber"
                          : "neutral"
                    }
                  >
                    {entry.type}
                  </GlassBadge>
                  <span className="text-xs text-fg-3">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                  {entry.nonce !== undefined ? (
                    <span className="font-mono text-xs text-accent">Nonce #{entry.nonce}</span>
                  ) : null}
                </div>

                <div className="font-mono text-xs text-fg">
                  Amount: ${entry.assetsUsdg} USDG
                  {entry.protocolFeeUsdg ? ` · Fee: $${entry.protocolFeeUsdg} USDG` : ""}
                </div>
              </div>

              <div className="text-xs text-fg-2">{entry.summary}</div>

              {entry.signatureDigest ? (
                <div className="pt-1">
                  <HexDataPill
                    label="ML-DSA-44 Sig Digest"
                    value={entry.signatureDigest}
                    headChars={12}
                    tailChars={8}
                  />
                </div>
              ) : null}
            </GlassCard>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {onchainActivities.map((item) => (
            <GlassCard
              key={`${item.txHash}-${item.type}`}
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
              <div className="text-xs text-fg-2">{item.summary}</div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
