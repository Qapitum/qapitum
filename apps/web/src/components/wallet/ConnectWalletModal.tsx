"use client";

import React, { useState } from "react";
import type { Address } from "viem";
import { GlassBadge, GlassButton } from "@qapitum/ui";
import { useQapitumApp } from "@/context/QapitumAppContext";
import { isWalletConnectConfigured } from "@/lib/wagmi";

export function ConnectWalletModal() {
  const {
    connectModalOpen,
    setConnectModalOpen,
    isWalletConnected,
    walletAddress,
    walletChainId,
    availableWallets,
    connectWithConnector,
    disconnectEvmWallet,
    switchToRobinhoodChain,
    deploymentConfig,
    saveCustomNetworkDeployment,
    resetCustomNetworkDeployment,
  } = useQapitumApp();

  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);

  const [customRpcUrl, setCustomRpcUrl] = useState(deploymentConfig.rpcUrl);
  const [customFactory, setCustomFactory] = useState(deploymentConfig.factoryAddress ?? "");

  if (!connectModalOpen) return null;

  const handleConnect = async (id: string) => {
    setConnectError(null);
    setConnectingId(id);
    try {
      await connectWithConnector(id);
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : "Wallet connection rejected or unavailable."
      );
    } finally {
      setConnectingId(null);
    }
  };

  const handleSwitchRobinhood = async () => {
    setConnectError(null);
    try {
      await switchToRobinhoodChain();
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? err.message
          : "Could not switch network automatically. Add Chain ID 4663 (https://rpc.mainnet.chain.robinhood.com) in your wallet."
      );
    }
  };

  const handleSaveCustomContracts = (e: React.FormEvent) => {
    e.preventDefault();
    saveCustomNetworkDeployment(4663, {
      rpcUrl: customRpcUrl.trim() || undefined,
      factoryAddress: (customFactory.trim() || undefined) as Address | undefined,
    });
    setShowAdvancedConfig(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-wallet-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={() => setConnectModalOpen(false)}
    >
      <div
        className="w-full max-w-[500px] rounded-[12px] border border-line bg-surface p-6 text-fg shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <div className="flex items-center gap-2">
              <GlassBadge tone="mainnet">Robinhood Chain · 4663</GlassBadge>
              <GlassBadge tone="verified">Non-Custodial</GlassBadge>
            </div>
            <h2
              id="connect-wallet-heading"
              className="mt-2.5 text-[20px] font-semibold tracking-tight text-fg"
            >
              {isWalletConnected ? "Connected EVM Wallet" : "Connect EVM Wallet"}
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
              Connect MetaMask, Rabby, Coinbase Wallet, or any EIP-6963 browser wallet on Robinhood Chain (Chain ID 4663) to stake USDG and manage post-quantum vaults.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConnectModalOpen(false)}
            aria-label="Close wallet dialog"
            className="rounded-[8px] border border-line px-2.5 py-1 text-[12.5px] font-medium text-fg-2 hover:bg-sunken hover:text-fg cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="mt-5 rounded-[10px] border border-line bg-sunken p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wider text-fg-3">
                Target Network
              </div>
              <div className="mt-0.5 text-[13.5px] font-medium text-fg">
                Robinhood Chain Mainnet · Chain ID 4663
              </div>
              <div className="mt-0.5 font-mono text-[11.5px] text-fg-3">
                RPC: {deploymentConfig.rpcUrl}
              </div>
            </div>
            {isWalletConnected && walletChainId !== 4663 ? (
              <GlassButton size="sm" variant="primary" onClick={() => void handleSwitchRobinhood()}>
                Switch Network
              </GlassButton>
            ) : (
              <GlassBadge tone="mainnet">Ready</GlassBadge>
            )}
          </div>
        </div>

        {isWalletConnected && walletAddress ? (
          <div className="mt-5 rounded-[10px] border border-line bg-sunken p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-fg-2">Connected Account</span>
              <GlassBadge tone={walletChainId === 4663 ? "mainnet" : "amber"}>
                {walletChainId === 4663
                  ? "Robinhood Chain (4663)"
                  : `Chain ${walletChainId ?? "Unknown"}`}
              </GlassBadge>
            </div>
            <div className="mt-1.5 break-all font-mono text-[13px] font-medium text-fg">
              {walletAddress}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {walletChainId !== 4663 ? (
                <GlassButton
                  size="sm"
                  variant="primary"
                  onClick={() => void handleSwitchRobinhood()}
                >
                  Add & Switch to Robinhood Chain
                </GlassButton>
              ) : null}
              <GlassButton
                size="sm"
                variant="secondary"
                onClick={() => {
                  void disconnectEvmWallet();
                }}
              >
                Disconnect Wallet
              </GlassButton>
              <GlassButton size="sm" variant="ghost" onClick={() => setConnectModalOpen(false)}>
                Done
              </GlassButton>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-2.5">
            {availableWallets.map((w) => (
              <button
                key={w.id}
                type="button"
                disabled={connectingId !== null}
                onClick={() => void handleConnect(w.id)}
                className="flex w-full items-center justify-between rounded-[10px] border border-line bg-sunken px-4 py-3 text-left transition-colors hover:border-line-strong cursor-pointer disabled:opacity-50"
              >
                <div>
                  <div className="text-[14px] font-medium text-fg">
                    {w.name === "Injected" ? "Browser Extension Wallet (EIP-1193)" : w.name}
                  </div>
                  <div className="text-[12px] text-fg-3">
                    {w.type === "injected"
                      ? "EIP-6963 browser extension (MetaMask, Rabby, Coinbase, Rainbow)"
                      : "WalletConnect v2 QR pairing"}
                  </div>
                </div>
                <span className="text-[12.5px] font-medium text-accent">
                  {connectingId === w.id ? "Connecting..." : "Connect"}
                </span>
              </button>
            ))}

            {!isWalletConnectConfigured() ? (
              <p className="pt-1 text-[11.5px] leading-relaxed text-fg-3">
                Browser extension and in-app wallets connect directly via EIP-6963 without intermediary relays.
              </p>
            ) : null}
          </div>
        )}

        {connectError ? (
          <div className="mt-4 rounded-[10px] border border-bad/40 bg-bad-soft px-3.5 py-2.5 text-[12.5px] text-bad">
            {connectError}
          </div>
        ) : null}

        <div className="mt-5 border-t border-line pt-4">
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-fg-3">
              Steakhouse USDG:{" "}
              <strong className="font-mono font-medium text-fg">
                {deploymentConfig.morphoVaultAddress?.slice(0, 10)}...
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setCustomRpcUrl(deploymentConfig.rpcUrl);
                setCustomFactory(deploymentConfig.factoryAddress ?? "");
                setShowAdvancedConfig((s) => !s);
              }}
              className="font-medium text-accent hover:underline cursor-pointer"
            >
              {showAdvancedConfig ? "Hide RPC & Factory Settings" : "Custom RPC / Factory"}
            </button>
          </div>

          {showAdvancedConfig ? (
            <form onSubmit={handleSaveCustomContracts} className="mt-3 space-y-2.5">
              <div>
                <label className="block text-[11.5px] font-medium text-fg-2">
                  Robinhood Chain RPC URL
                </label>
                <input
                  type="text"
                  value={customRpcUrl}
                  onChange={(e) => setCustomRpcUrl(e.target.value)}
                  placeholder="https://rpc.mainnet.chain.robinhood.com"
                  className="qp-input mt-1 font-mono text-[12px]"
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-medium text-fg-2">
                  QapitumVaultFactory Address (Optional)
                </label>
                <input
                  type="text"
                  value={customFactory}
                  onChange={(e) => setCustomFactory(e.target.value)}
                  placeholder="0x..."
                  className="qp-input mt-1 font-mono text-[12px]"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <GlassButton type="submit" size="sm" variant="primary">
                  Save Settings
                </GlassButton>
                <GlassButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    resetCustomNetworkDeployment(4663);
                    setShowAdvancedConfig(false);
                  }}
                >
                  Reset Defaults
                </GlassButton>
              </div>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
