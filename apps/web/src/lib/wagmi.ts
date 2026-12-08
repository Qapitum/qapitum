"use client";

import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors/injected";
import {
  localAnvilChain,
  robinhoodMainnetChain,
  robinhoodTestnetChain
} from "@qapitum/config";
import { getChainDeploymentConfig } from "./deployments";

export const WALLETCONNECT_PROJECT_ID =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || "";

export const SUPPORTED_EVM_CHAINS = [
  robinhoodTestnetChain,
  localAnvilChain,
  robinhoodMainnetChain
] as const;

export function createQapitumWagmiConfig() {
  return createConfig({
    chains: SUPPORTED_EVM_CHAINS,
    multiInjectedProviderDiscovery: true,
    connectors: [
      injected({
        shimDisconnect: true
      })
    ],
    transports: {
      [robinhoodTestnetChain.id]: http(getChainDeploymentConfig(46630).rpcUrl),
      [localAnvilChain.id]: http(getChainDeploymentConfig(31337).rpcUrl),
      [robinhoodMainnetChain.id]: http(getChainDeploymentConfig(4663).rpcUrl)
    },
    ssr: true
  });
}

export const wagmiConfig = createQapitumWagmiConfig();

export function getAddEthereumChainParameter(chainId: 31337 | 46630 | 4663) {
  const cfg = getChainDeploymentConfig(chainId);
  if (chainId === 46630) {
    return {
      chainId: "0xb626",
      chainName: robinhoodTestnetChain.name,
      nativeCurrency: robinhoodTestnetChain.nativeCurrency,
      rpcUrls: [cfg.rpcUrl],
      blockExplorerUrls: [robinhoodTestnetChain.blockExplorers.default.url]
    };
  }
  if (chainId === 4663) {
    return {
      chainId: "0x1237",
      chainName: robinhoodMainnetChain.name,
      nativeCurrency: robinhoodMainnetChain.nativeCurrency,
      rpcUrls: [cfg.rpcUrl],
      blockExplorerUrls: [robinhoodMainnetChain.blockExplorers.default.url]
    };
  }
  return {
    chainId: "0x7a69",
    chainName: localAnvilChain.name,
    nativeCurrency: localAnvilChain.nativeCurrency,
    rpcUrls: [cfg.rpcUrl]
  };
}
