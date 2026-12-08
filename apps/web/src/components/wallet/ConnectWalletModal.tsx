"use client";

import React, { useState } from "react";
import { CheckCircle2, ExternalLink, Settings2, ShieldCheck, Wallet, X } from "lucide-react";
import type { Address } from "viem";
import { useConnect, useConnectors } from "wagmi";
import { GlassBadge, GlassButton, HexDataPill } from "@qapitum/ui";
import { useQapitumApp } from "@/context/QapitumAppContext";
import { WALLETCONNECT_PROJECT_ID } from "@/lib/wagmi";

export function ConnectWalletModal() {
  const {
    connectModalOpen,
    setConnectModalOpen,
    isWalletConnected,
    walletAddress,
    walletChainId,
    connectorName,
    disconnectWallet,
    switchOrAddNetwork,
    deploymentConfig,
    updateRuntimeDeployment,
    resetRuntimeDeployment,
    setMode
  } = useQapitumApp();

  const connectors = useConnectors();
  const { connectAsync, isPending } = useConnect();

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showEndpointConfig, setShowEndpointConfig] = useState<boolean>(false);
  const [cfgChain, setCfgChain] = useState<31337 | 46630>(31337);
  const [cfgRpc, setCfgRpc] = useState<string>(deploymentConfig.rpcUrl);
  const [cfgFactory, setCfgFactory] = useState<string>(deploymentConfig.factoryAddress ?? "");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  if (!connectModalOpen) return null;

  // Deduplicate EIP-6963 + fallback injected connectors when EIP-6963 discovers real extensions
  const eip6963Connectors = connectors.filter((c) => c.id !== "injected");
  const fallbackInjected = connectors.find((c) => c.id === "injected");
  const hasWindowEthereum =
    typeof window !== "undefined" && Boolean((window as unknown as { ethereum?: unknown }).ethereum);

  const visibleConnectors =
    eip6963Connectors.length > 0
      ? eip6963Connectors
      : hasWindowEthereum && fallbackInjected
        ? [fallbackInjected]
        : [];

  const handleConnect = async (connector: (typeof connectors)[number]) => {
    setErrorMsg(null);
    try {
      await connectAsync({ connector });
      setMode("onchain");
      setConnectModalOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Wallet connection cancelled or failed.";
      setErrorMsg(msg);
    }
  };

  const handleSaveEndpoint = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSavedNotice(null);
    if (cfgFactory && !/^0x[0-9a-fA-F]{40}$/.test(cfgFactory.trim())) {
      setErrorMsg("Factory address must be a valid 40-hex-character EVM address (0x...).");
      return;
    }
    updateRuntimeDeployment({
      chainId: cfgChain,
      rpcUrl: cfgRpc.trim() || undefined,
      factoryAddress: cfgFactory.trim() ? (cfgFactory.trim() as Address) : undefined,
      verifierAddress: cfgFactory.trim() ? (cfgFactory.trim() as Address) : undefined
    });
    setSavedNotice(`Saved custom RPC and factory endpoint for Chain ID ${cfgChain}.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-wallet-title"
      className="qp-theme-light fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[#080a0d]/60"
      onClick={() => setConnectModalOpen(false)}
    >
      <div
        className="w-full max-w-[480px] rounded-[12px] bg-surface border border-line shadow-[0_24px_64px_-24px_rgba(8,10,13,0.45)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-sunken">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-4 h-4 text-accent" />
            <h2 id="connect-wallet-title" className="text-[16px] font-medium text-fg">
              {isWalletConnected ? "Connected EVM Wallet" : "Connect an EVM Wallet"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setConnectModalOpen(false)}
            aria-label="Close wallet dialog"
            className="p-1.5 rounded-[6px] text-fg-3 hover:text-fg hover:bg-surface transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {isWalletConnected && walletAddress ? (
            <div className="space-y-4">
              <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-fg-3">Connected via {connectorName ?? "Injected"}</span>
                  <GlassBadge tone="mainnet">Connected</GlassBadge>
                </div>
                <HexDataPill value={walletAddress} headChars={10} tailChars={8} />
                <div className="text-xs text-fg-2">
                  Active Chain ID: <code className="qp-code">{walletChainId ?? "Unknown"}</code>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-fg-2">Switch or Add Network</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <GlassButton
                    variant={walletChainId === 46630 ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => void switchOrAddNetwork(46630).catch((e) => setErrorMsg(String(e.message ?? e)))}
                  >
                    Testnet (46630)
                  </GlassButton>
                  <GlassButton
                    variant={walletChainId === 31337 ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => void switchOrAddNetwork(31337).catch((e) => setErrorMsg(String(e.message ?? e)))}
                  >
                    Local EVM (31337)
                  </GlassButton>
                  <GlassButton
                    variant={walletChainId === 4663 ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => void switchOrAddNetwork(4663).catch((e) => setErrorMsg(String(e.message ?? e)))}
                  >
                    Mainnet Read (4663)
                  </GlassButton>
                </div>
              </div>

              <div className="pt-2 flex justify-between items-center border-t border-line">
                <span className="text-xs text-fg-3">
                  Your EVM wallet funds deposits and gas; withdrawals require ML-DSA-44.
                </span>
                <GlassButton
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    disconnectWallet();
                    setConnectModalOpen(false);
                  }}
                >
                  Disconnect
                </GlassButton>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-[13.5px] leading-relaxed text-fg-2">
                Connect your EVM wallet to fund USDG deposits and pay transaction gas. Connecting never
                triggers automatic token approvals or signatures.
              </p>

              {visibleConnectors.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-fg-3">Detected Browser Wallets (EIP-6963 / EIP-1193)</div>
                  {visibleConnectors.map((c) => (
                    <button
                      key={c.uid}
                      type="button"
                      disabled={isPending}
                      onClick={() => void handleConnect(c)}
                      className="w-full flex items-center justify-between px-4 py-3 rounded-[10px] border border-line hover:border-line-strong bg-surface hover:bg-sunken transition-colors text-left cursor-pointer disabled:opacity-50"
                    >
                      <span className="flex items-center gap-3">
                        {c.icon ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.icon} alt="" className="w-6 h-6 rounded-[5px]" />
                        ) : (
                          <Wallet className="w-5 h-5 text-accent" />
                        )}
                        <span className="text-[14.5px] font-medium text-fg">{c.name}</span>
                      </span>
                      <GlassBadge tone="verified">Detected</GlassBadge>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-2.5 text-xs text-fg-2">
                  <div className="font-medium text-fg">No injected browser wallet detected</div>
                  <p className="leading-relaxed">
                    Install an EIP-6963 compatible wallet extension such as MetaMask, Rabby, Rainbow, or
                    Coinbase Wallet Extension to execute live transactions, or continue in the interactive
                    browser Demo with real ML-DSA-44 cryptography.
                  </p>
                  <GlassButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setMode("demo");
                      setConnectModalOpen(false);
                    }}
                  >
                    Continue in Simulated Demo Mode
                  </GlassButton>
                </div>
              )}

              <div className="rounded-[10px] border border-line p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-fg">WalletConnect QR (Mobile Wallets)</span>
                  <GlassBadge tone={WALLETCONNECT_PROJECT_ID ? "testnet" : "neutral"}>
                    {WALLETCONNECT_PROJECT_ID ? "Project ID Set" : "Not Configured"}
                  </GlassBadge>
                </div>
                <p className="text-fg-3 leading-relaxed">
                  {WALLETCONNECT_PROJECT_ID
                    ? "Project ID detected; install @walletconnect/ethereum-provider in non-airgapped builds to enable QR pairing."
                    : "Optional mobile QR pairing requires NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID in environment configuration."}
                </p>
              </div>

              <div className="rounded-[10px] bg-sunken border border-line p-3.5 flex items-start gap-2.5 text-xs text-fg-2">
                <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <span>
                  Post-quantum ML-DSA-44 signing keys are generated independently via WebCrypto CSPRNG and
                  never derived from your EVM wallet signature.
                </span>
              </div>
            </div>
          )}

          {errorMsg ? (
            <div className="rounded-[8px] border border-bad/40 bg-bad-soft px-3.5 py-2.5 text-xs text-bad">
              {errorMsg}
            </div>
          ) : null}

          <div className="border-t border-line pt-4">
            <button
              type="button"
              onClick={() => setShowEndpointConfig((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-3 hover:text-fg cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              {showEndpointConfig ? "Hide" : "Configure"} Local / Testnet RPC & Factory Endpoint
            </button>

            {showEndpointConfig ? (
              <form onSubmit={handleSaveEndpoint} className="mt-3 space-y-3 rounded-[10px] bg-sunken border border-line p-3.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCfgChain(31337)}
                    className={`h-8 rounded-[6px] text-xs font-medium border cursor-pointer ${
                      cfgChain === 31337 ? "bg-surface border-line-strong text-fg" : "border-transparent text-fg-3"
                    }`}
                  >
                    Local EVM (31337)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCfgChain(46630)}
                    className={`h-8 rounded-[6px] text-xs font-medium border cursor-pointer ${
                      cfgChain === 46630 ? "bg-surface border-line-strong text-fg" : "border-transparent text-fg-3"
                    }`}
                  >
                    Testnet (46630)
                  </button>
                </div>
                <div>
                  <label className="block text-[11px] text-fg-3 mb-1">RPC URL</label>
                  <input
                    type="text"
                    value={cfgRpc}
                    onChange={(e) => setCfgRpc(e.target.value)}
                    placeholder="http://127.0.0.1:8545"
                    className="qp-input font-mono text-xs !py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-fg-3 mb-1">QapitumVaultFactory Address</label>
                  <input
                    type="text"
                    value={cfgFactory}
                    onChange={(e) => setCfgFactory(e.target.value)}
                    placeholder="0x..."
                    className="qp-input font-mono text-xs !py-2"
                  />
                </div>
                {savedNotice ? (
                  <div className="text-[11px] text-ok inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {savedNotice}
                  </div>
                ) : null}
                <div className="flex gap-2">
                  <GlassButton type="submit" variant="primary" size="sm">
                    Save Endpoint
                  </GlassButton>
                  <GlassButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      resetRuntimeDeployment(cfgChain);
                      setCfgFactory("");
                      setSavedNotice(`Cleared custom endpoint for Chain ${cfgChain}.`);
                    }}
                  >
                    Reset
                  </GlassButton>
                </div>
              </form>
            ) : null}
          </div>

          <div className="flex items-center justify-between text-[11.5px] text-fg-3 pt-1">
            <span>Independent CLI exit always available</span>
            <a href="/docs" className="inline-flex items-center gap-1 qp-link">
              Recovery guide
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
