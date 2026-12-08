"use client";

import React from "react";
import { CheckCircle2, ExternalLink, Loader2, ShieldAlert, X } from "lucide-react";
import { HexDataPill } from "@qapitum/ui";
import { useQapitumApp } from "@/context/QapitumAppContext";

export function TxStatusBanner() {
  const { txState, clearTxState } = useQapitumApp();

  if (txState.status === "idle") return null;

  const isPending = txState.status === "awaiting_wallet" || txState.status === "submitted";
  const isError = txState.status === "error" || txState.status === "reverted";

  const boxClass = isError
    ? "border-bad/40 bg-bad-soft text-bad"
    : txState.status === "confirmed"
      ? "border-ok/40 bg-ok-soft text-ok"
      : "border-accent/35 bg-accent-soft text-accent";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mb-6 rounded-[10px] border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${boxClass}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {isPending ? (
          <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
        ) : isError ? (
          <ShieldAlert className="w-4 h-4 shrink-0" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0" />
        )}
        <div className="space-y-0.5">
          <div className="font-medium">
            {isError ? txState.errorMessage ?? "Transaction failed" : txState.label}
          </div>
          {txState.gasUsed ? (
            <div className="text-[11px] opacity-85 font-mono">
              Measured execution gas: {txState.gasUsed.toLocaleString()}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {txState.txHash ? (
          <HexDataPill
            label="Tx"
            value={txState.txHash}
            headChars={8}
            tailChars={6}
            href={txState.explorerUrl ?? undefined}
          />
        ) : null}
        {txState.explorerUrl ? (
          <a
            href={txState.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline font-medium"
          >
            Explorer
            <ExternalLink className="w-3 h-3" />
          </a>
        ) : null}
        <button
          type="button"
          onClick={clearTxState}
          aria-label="Dismiss transaction banner"
          className="p-1 rounded hover:bg-black/5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
