"use client";

import React, { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { QapitumAppProvider } from "@/context/QapitumAppContext";
import { ConnectWalletModal } from "@/components/wallet/ConnectWalletModal";
import { wagmiConfig } from "@/lib/wagmi";

export function Web3Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            refetchOnWindowFocus: false
          }
        }
      })
  );

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <QapitumAppProvider>
          {children}
          <ConnectWalletModal />
        </QapitumAppProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
