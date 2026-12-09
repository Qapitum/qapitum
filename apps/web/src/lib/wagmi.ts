"use client";

import { createConfig, http } from "wagmi";
import { injected, walletConnect } from "wagmi/connectors";
import {
  localAnvilChain,
  robinhoodMainnetChain,
  robinhoodTestnetChain,
} from "@qapitum/config";

export const SUPPORTED_EVM_CHAINS = [
  robinhoodMainnetChain,
  robinhoodTestnetChain,
  localAnvilChain,
] as const;

const walletConnectProjectId =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() || "";

const mainnetRpc =
  process.env.NEXT_PUBLIC_MAINNET_RPC_URL?.trim() ||
  robinhoodMainnetChain.rpcUrls.default.http[0];
const testnetRpc =
  process.env.NEXT_PUBLIC_TESTNET_RPC_URL?.trim() ||
  robinhoodTestnetChain.rpcUrls.default.http[0];
const localRpc =
  process.env.NEXT_PUBLIC_LOCAL_RPC_URL?.trim() ||
  localAnvilChain.rpcUrls.default.http[0];

export const wagmiConfig = createConfig({
  chains: SUPPORTED_EVM_CHAINS,
  multiInjectedProviderDiscovery: true,
  ssr: true,
  connectors: [
    injected({ shimDisconnect: true }),
    ...(walletConnectProjectId
      ? [
          walletConnect({
            projectId: walletConnectProjectId,
            metadata: {
              name: "Qapitum",
              description:
                "Non-custodial USDG yield staking and post-quantum vault custody on Robinhood Chain",
              url: "https://qapitum.tech",
              icons: ["https://qapitum.tech/favicon.svg"],
            },
            showQrModal: true,
          }),
        ]
      : []),
  ],
  transports: {
    [robinhoodMainnetChain.id]: http(mainnetRpc, { batch: true }),
    [robinhoodTestnetChain.id]: http(testnetRpc, { batch: true }),
    [localAnvilChain.id]: http(localRpc, { batch: true }),
  },
});

export function isWalletConnectConfigured(): boolean {
  return walletConnectProjectId.length > 0;
}
