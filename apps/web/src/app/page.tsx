"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { QAPITUM_UPSTREAM_PINS, ROBINHOOD_MAINNET_EXTERNAL } from "@qapitum/config";
import { useQapitumApp } from "@/context/QapitumAppContext";
import { StatusMark } from "@/components/editorial/Editorial";

const SCULPTURE_MASK = [
  "linear-gradient(90deg, transparent 0%, #000 42%)",
  "linear-gradient(180deg, transparent 0%, #000 12%, #000 48%, transparent 72%)"
].join(", ");

function shortAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function PrimaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="qp-btn-primary inline-flex items-center gap-2 h-12 px-6 rounded-[10px] text-[15px] font-medium"
    >
      {children}
    </Link>
  );
}

function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="qp-link inline-flex items-center gap-1.5 text-[15px] font-medium">
      {children}
      <ArrowRight className="w-4 h-4" aria-hidden="true" />
    </Link>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="qp-theme-dark">
      <div className="relative md:h-[clamp(697px,calc(100svh-73px),817px)] overflow-hidden">
        <picture className="absolute inset-0 block">
          <source media="(max-width: 767px)" srcSet="/images/hero-landscape-mobile.webp" width={1080} height={1317} />
          <source
            media="(min-width: 768px)"
            srcSet="/images/hero-landscape-1440.webp 1440w, /images/hero-landscape.webp 2560w"
            sizes="100vw"
            width={2560}
            height={1086}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/hero-landscape.webp"
            alt="Painted panorama of a quiet mountain valley at dawn, a river winding far below"
            width={2560}
            height={1086}
            fetchPriority="high"
            decoding="async"
            className="qp-reveal absolute inset-0 w-full h-full object-cover object-[50%_100%] md:object-[60%_55%]"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 md:hidden bg-[linear-gradient(180deg,rgba(8,10,13,0.55)_0%,rgba(8,10,13,0.35)_45%,rgba(8,10,13,0)_70%)]"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 hidden md:block bg-[linear-gradient(100deg,rgba(8,10,13,0.62)_0%,rgba(8,10,13,0.38)_38%,rgba(8,10,13,0)_64%)]"
          />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[180px] bg-[linear-gradient(180deg,rgba(8,10,13,0.5)_0%,rgba(8,10,13,0)_100%)]"
          />
        </picture>

        <div className="relative qp-container pt-[133px] pb-[280px] md:pt-[189px] md:pb-0">
          <div className="max-w-[920px] qp-rise">
            <p className="qp-eyebrow !text-silver mb-6">Post-quantum yield infrastructure</p>
            <h1 id="hero-title" className="qp-display-xl text-porcelain">
              Earn today.
              <br />
              <span className="hero-title-accent md:whitespace-nowrap">Stay secure tomorrow.</span>
            </h1>
            <p className="mt-7 max-w-[520px] text-[17px] md:text-[18px] leading-[1.6] text-[#DCE1E9]">
              Put your USDG to work. Qapitum is designed to protect withdrawal authorization with
              post-quantum cryptography.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
              <PrimaryLink href="/app">Start earning</PrimaryLink>
              <Link
                href="/protocol"
                className="inline-flex items-center gap-1.5 text-[15px] font-medium text-porcelain underline decoration-porcelain/40 hover:decoration-porcelain underline-offset-[5px]"
              >
                Explore the protocol
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
            <p className="mt-5 text-[13px] text-[#C9CFD8]">
              Live on Robinhood Chain (Chain ID 4663). Stake USDG directly into Steakhouse USDG or
              secure exits with ML-DSA-44 vaults.
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-line">
        <div className="qp-container py-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-0 text-[14px] text-fg-2">
            {["ML-DSA-44 · NIST FIPS 204", "Non-custodial USDG yield", "Robinhood Chain · 4663"].map((item, i) => (
              <li key={item} className="flex items-center">
                {i > 0 ? <span aria-hidden="true" className="hidden sm:inline mx-4 h-3.5 w-px bg-line-strong" /> : null}
                {item}
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-fg-3">
            Non-custodial protocol. Yield is variable lending interest and not guaranteed.{" "}
            <Link href="/risks" className="qp-link !text-fg-2">
              Read the risks
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

function ProductIntro() {
  return (
    <section aria-labelledby="intro-title" className="qp-theme-light qp-section">
      <div className="qp-container grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6">
        <div className="lg:col-span-6">
          <p className="qp-eyebrow mb-5">How you earn</p>
          <h2 id="intro-title" className="qp-display-lg text-fg">
            Your capital,
            <br />
            put to work.
          </h2>
        </div>
        <div className="lg:col-span-5 lg:col-start-8 space-y-6 lg:pt-12">
          <p className="qp-lede">
            You deposit USDG into a vault contract that belongs only to you. The vault supplies it to
            Steakhouse USDG, an ERC-4626 lending vault on Morpho, where borrowers pay variable
            interest.
          </p>
          <p className="text-[16px] leading-relaxed text-fg-2">
            The rate moves with borrowing demand. It can rise, it can fall, and it is never
            guaranteed. Morpho lending markets carry smart-contract, borrower default, and
            utilization liquidity risks independent of Qapitum authorization.
          </p>
          <dl className="grid grid-cols-2 border-t border-line pt-6 gap-6">
            <div>
              <dt className="text-[13px] text-fg-3">Fee on principal</dt>
              <dd className="mt-1 text-[28px] tracking-[-0.03em] tabular-nums text-fg">0%</dd>
            </div>
            <div>
              <dt className="text-[13px] text-fg-3">Fee on net realized yield</dt>
              <dd className="mt-1 text-[28px] tracking-[-0.03em] tabular-nums text-fg">0% active</dd>
              <dd className="text-[12px] text-fg-3">0% on direct stakes · 10% hard cap</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

function DashboardPreview({ apy, apyLive }: { apy: string; apyLive: boolean }) {
  const activity = [
    { label: "Withdrawal signed with ML-DSA-44", detail: "Verified onchain", amount: "-1,000.00" },
    { label: "Yield accrued", detail: "Steakhouse USDG", amount: "+41.27" },
    { label: "Deposit", detail: "Exact allowance from wallet", amount: "+10,000.00" }
  ];

  return (
    <figure className="qp-card overflow-hidden shadow-[0_1px_2px_rgba(16,20,26,0.04),0_24px_48px_-28px_rgba(16,20,26,0.18)]">
      <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-line bg-sunken">
        <span className="text-[13px] text-fg-2">Personal vault</span>
        <span className="inline-flex items-center gap-2 text-[12.5px] text-ok">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-ok" />
          Post-quantum key verified
        </span>
      </div>
      <div className="p-5 sm:p-7 space-y-7">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <div className="text-[13px] text-fg-3">Account value</div>
            <div className="mt-1.5 text-[40px] sm:text-[46px] leading-none tracking-[-0.035em] tabular-nums text-fg">
              $9,041.27
            </div>
          </div>
          <div className="flex gap-2.5">
            <span className="qp-btn-primary inline-flex items-center h-10 px-4 rounded-[9px] text-[14px] font-medium">Deposit</span>
            <span className="qp-btn-secondary inline-flex items-center h-10 px-4 rounded-[9px] text-[14px] font-medium">Withdraw</span>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-4 border-y border-line py-5">
          <div>
            <dt className="text-[12.5px] text-fg-3">Deposited</dt>
            <dd className="mt-1 text-[17px] tabular-nums text-fg">$9,000.00</dd>
          </div>
          <div>
            <dt className="text-[12.5px] text-fg-3">Net earnings</dt>
            <dd className="mt-1 text-[17px] tabular-nums text-ok">+$41.27</dd>
          </div>
          <div>
            <dt className="text-[12.5px] text-fg-3">Variable APY</dt>
            <dd className="mt-1 text-[17px] tabular-nums text-fg">{apy}</dd>
            <dd className="text-[11.5px] text-fg-3">{apyLive ? "Live, Steakhouse USDG" : "Steakhouse USDG"}</dd>
          </div>
        </dl>

        <div>
          <div className="text-[13px] text-fg-3 mb-2">Recent activity</div>
          <ul className="divide-y divide-line">
            {activity.map((a) => (
              <li key={a.label} className="flex items-center justify-between gap-4 py-3 text-[14px]">
                <span>
                  <span className="text-fg">{a.label}</span>
                  <span className="block text-[12.5px] text-fg-3">{a.detail}</span>
                </span>
                <span className="tabular-nums text-fg">{a.amount}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <figcaption className="px-5 py-3 border-t border-line text-[12px] text-fg-3 bg-sunken">
        Vault portfolio view. Live APY reads directly from Robinhood Chain (4663) and Morpho.
      </figcaption>
    </figure>
  );
}

function EarnExperience() {
  const { liveTelemetry } = useQapitumApp();
  const live = liveTelemetry && liveTelemetry.netApyPercent !== null ? liveTelemetry.netApyPercent : null;

  return (
    <section aria-labelledby="earn-title" className="qp-theme-light pb-16 lg:pb-[120px]">
      <div className="qp-container grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-6 items-center">
        <div className="lg:col-span-5 space-y-6">
          <p className="qp-eyebrow">The Earn app</p>
          <h2 id="earn-title" className="qp-display-md text-fg">Deposit. Earn. Withdraw.</h2>
          <p className="text-[16px] leading-relaxed text-fg-2">
            One account view with the numbers that matter: your principal cost basis, accrued earnings,
            strategy custody, and current variable rate. Fees and liquidity are stated before you sign.
          </p>
          <ul className="space-y-3 text-[15px] text-fg-2">
            <li className="flex gap-3">
              <span className="tabular-nums text-fg-3">1</span>Connect an EVM wallet, verify your encrypted PQ backup, and deploy your vault.
            </li>
            <li className="flex gap-3">
              <span className="tabular-nums text-fg-3">2</span>Deposit USDG with exact ERC-20 allowances to earn Morpho lending yield.
            </li>
            <li className="flex gap-3">
              <span className="tabular-nums text-fg-3">3</span>Withdraw from any gas-paying wallet by signing with your ML-DSA-44 key.
            </li>
          </ul>
          <div className="pt-2">
            <TextLink href="/app">Open the Earn app</TextLink>
          </div>
        </div>
        <div className="lg:col-span-6 lg:col-start-7">
          <DashboardPreview apy={live !== null ? `${live.toFixed(2)}%` : "Unavailable"} apyLive={live !== null} />
        </div>
      </div>
    </section>
  );
}

function SecurityChapter() {
  return (
    <section aria-labelledby="security-title" className="qp-theme-dark relative overflow-hidden">
      <div aria-hidden="true" className="absolute inset-y-0 right-0 hidden lg:block w-[60%]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/security-sculpture.webp"
          srcSet="/images/security-sculpture-1280.webp 1280w, /images/security-sculpture.webp 2400w"
          sizes="60vw"
          alt=""
          width={2400}
          height={1350}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-[88%_40%]"
          style={{
            maskImage: SCULPTURE_MASK,
            WebkitMaskImage: SCULPTURE_MASK,
            maskComposite: "intersect",
            WebkitMaskComposite: "source-in"
          }}
        />
      </div>
      <div className="relative qp-container qp-section">
        <div className="max-w-[540px] space-y-7">
          <p className="qp-eyebrow">Security</p>
          <h2 id="security-title" className="qp-display-lg text-fg">
            You focus on earning.
            <br />
            <span className="hero-title-accent">We handle the cryptographic complexity.</span>
          </h2>
          <p className="text-[17px] leading-relaxed text-fg-2">
            Standard wallets authorize transfers with classical elliptic-curve signatures. Qapitum
            vaults hold Morpho shares directly inside your personal contract and require a
            2,420-byte ML-DSA-44 signature (NIST FIPS 204) verified onchain before any asset exits.
          </p>
        </div>

        <div className="lg:hidden mt-10 -mx-5 md:-mx-10 h-[280px] md:h-[420px] relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/security-sculpture-1280.webp"
            alt=""
            width={1280}
            height={720}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover object-[82%_50%]"
          />
        </div>

        <dl className="relative mt-14 lg:mt-24 grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10 border-t border-line pt-8">
          {[
            {
              t: "Encrypted local keys",
              d: "Your post-quantum key is generated via WebCrypto CSPRNG and stored only inside Argon2id + AES-256-GCM encrypted backups."
            },
            {
              t: "Independent CLI exit",
              d: "Even if the Qapitum website is offline or your original EVM wallet is lost, you can exit directly onchain via the open-source CLI."
            },
            {
              t: "Clear scope",
              d: "Qapitum protects vault exit authorization. Underlying chain consensus, USDG issuer reserves, and Morpho smart contracts remain separate external layers."
            }
          ].map((x) => (
            <div key={x.t}>
              <dt className="text-[16px] text-fg">{x.t}</dt>
              <dd className="mt-2 text-[14.5px] leading-relaxed text-fg-3">{x.d}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-10">
          <Link
            href="/security"
            className="inline-flex items-center gap-1.5 text-[15px] font-medium text-fg underline decoration-fg/40 hover:decoration-fg underline-offset-[5px]"
          >
            Read the security model
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function VaultDeed() {
  const terms: Array<[string, string, boolean?]> = [
    ["Controlled by", "Your ML-DSA-44 signing key"],
    ["Key generated", "On your device, never on a server"],
    ["Backup", "Argon2id + AES-256-GCM, restore verified"],
    ["Key commitment", "20,545 B pkBlob, codehash pinned"],
    ["Admin keys", "None", true],
    ["Upgrade path", "None", true],
    ["Exit", "Any gas payer, with your signature"]
  ];

  return (
    <figure className="qp-theme-dark qp-instrument overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 px-6 md:px-8 pt-7 pb-6">
        <div>
          <div className="text-[13px] text-fg-3">Personal vault</div>
          <div className="mt-1.5 text-[24px] leading-tight tracking-[-0.03em] text-fg">One contract. One owner.</div>
        </div>
        <StatusMark tone="ok" className="mt-1.5">
          Self custody
        </StatusMark>
      </div>
      <dl className="border-t border-line divide-y divide-line">
        {terms.map(([k, v, strong]) => (
          <div key={k} className="flex items-baseline justify-between gap-6 px-6 md:px-8 py-3.5 text-[14px]">
            <dt className="text-fg-3 shrink-0">{k}</dt>
            <dd className={`text-right ${strong ? "text-ok" : "text-fg"}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <figcaption className="px-6 md:px-8 py-4 border-t border-line bg-sunken text-[12.5px] leading-relaxed text-fg-3">
        Properties of every Qapitum vault, enforced by contract code rather than by policy.
      </figcaption>
    </figure>
  );
}

function HowItWorks() {
  const steps = [
    {
      t: "Activate & verify backup",
      d: "Generate a post-quantum signing key locally, seal an Argon2id + AES-256-GCM backup, and verify restore decryption before funding."
    },
    {
      t: "Deploy personal vault",
      d: "Create a deterministic CREATE2 vault bound to your 20,545-byte pkBlob codehash. Zero transferable wrapper tokens, zero admin keys."
    },
    {
      t: "Earn and withdraw",
      d: "Supply USDG into Morpho to earn variable interest. Sign exact exit parameters with ML-DSA-44 from the web app or standalone CLI."
    }
  ];

  return (
    <section aria-labelledby="how-title" className="qp-theme-light qp-section">
      <div className="qp-container grid grid-cols-1 lg:grid-cols-12 gap-14 lg:gap-8">
        <div className="lg:col-span-5">
          <p className="qp-eyebrow mb-5">How it works</p>
          <h2 id="how-title" className="qp-display-lg text-fg">
            Your vault.
            <br />
            Your keys.
          </h2>
          <p className="mt-6 text-[16.5px] leading-relaxed text-fg-2 max-w-[460px]">
            Qapitum never holds your funds or your keys. If you lose both your key and its encrypted
            backup, nobody, including us, can move the assets for you. That is true self custody.
          </p>

          <ol className="relative mt-12">
            <span aria-hidden="true" className="absolute left-[7px] top-3 bottom-3 w-px bg-line-strong" />
            {steps.map((s, i) => (
              <li key={s.t} className="relative pl-11 pb-9 last:pb-0">
                <span
                  aria-hidden="true"
                  className={`absolute left-0 top-[3px] w-[15px] h-[15px] rounded-full border ${
                    i === steps.length - 1 ? "border-fg bg-fg" : "border-fg-3 bg-page"
                  }`}
                />
                <div className="font-mono text-[12px] text-fg-3 tabular-nums">Step 0{i + 1}</div>
                <h3 className="mt-1.5 text-[19px] text-fg">{s.t}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-fg-2 max-w-[460px]">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="lg:col-span-6 lg:col-start-7 lg:pt-3">
          <div className="lg:sticky lg:top-28">
            <VaultDeed />
          </div>
        </div>
      </div>
    </section>
  );
}

function Transparency() {
  const verifier = QAPITUM_UPSTREAM_PINS.fireblocksMldsaVerifier;
  const rows: Array<{ k: string; status: string; tone: "ok" | "warn" | "neutral"; ref: React.ReactNode }> = [
    {
      k: "Robinhood Chain network",
      status: "Live · Chain 4663",
      tone: "ok",
      ref: "Connected directly to https://rpc.mainnet.chain.robinhood.com with EIP-6963 browser wallet support."
    },
    {
      k: "Direct USDG yield staking",
      status: "Active onchain",
      tone: "ok",
      ref: "Permissionless ERC-4626 supply and withdrawal into Steakhouse USDG with exact single-operation allowances."
    },
    {
      k: "ML-DSA-44 verifier",
      status: "Pinned & verified",
      tone: "ok",
      ref: (
        <a href={`${verifier.repository}/tree/${verifier.commit}`} target="_blank" rel="noopener noreferrer" className="qp-link">
          fireblocks-labs/evm-ml-dsa-verifier at {verifier.commit.slice(0, 8)}
        </a>
      )
    },
    {
      k: "USDG token",
      status: "Verified",
      tone: "ok",
      ref: (
        <a href={ROBINHOOD_MAINNET_EXTERNAL.usdg.explorerUrl} target="_blank" rel="noopener noreferrer" className="qp-link font-mono text-[13px]">
          {shortAddress(ROBINHOOD_MAINNET_EXTERNAL.usdg.address)}
        </a>
      )
    },
    {
      k: "Steakhouse USDG lending vault",
      status: "Verified",
      tone: "ok",
      ref: (
        <a
          href={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.explorerUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="qp-link font-mono text-[13px]"
        >
          {shortAddress(ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address)}
        </a>
      )
    }
  ];

  const toneClass = { ok: "text-ok", warn: "text-gold", neutral: "text-fg-2" } as const;

  return (
    <section aria-labelledby="verify-title" className="qp-theme-light bg-sunken qp-section border-t border-line">
      <div className="qp-container grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-6">
        <div className="lg:col-span-4 space-y-6">
          <p className="qp-eyebrow">Transparency</p>
          <h2 id="verify-title" className="qp-display-md text-fg">Built to be verified.</h2>
          <p className="text-[15.5px] leading-relaxed text-fg-2">
            Current status, stated plainly. Every external address links to the public block explorer.
          </p>
          <TextLink href="/protocol">See protocol evidence & benchmarks</TextLink>
        </div>
        <div className="lg:col-span-7 lg:col-start-6">
          <table className="w-full text-left text-[14.5px]">
            <caption className="sr-only">Deployment, audit and integration status</caption>
            <thead>
              <tr className="border-b border-line-strong text-[12.5px] text-fg-3">
                <th scope="col" className="py-3 pr-4 font-normal">Component</th>
                <th scope="col" className="py-3 pr-4 font-normal">Status</th>
                <th scope="col" className="py-3 font-normal hidden sm:table-cell">Reference</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.k} className="border-b border-line align-top">
                  <th scope="row" className="py-4 pr-4 font-normal text-fg">
                    {r.k}
                    <div className="sm:hidden mt-1.5 text-[13px] text-fg-3">{r.ref}</div>
                  </th>
                  <td className={`py-4 pr-4 whitespace-nowrap ${toneClass[r.tone]}`}>{r.status}</td>
                  <td className="py-4 text-[13.5px] text-fg-3 hidden sm:table-cell">{r.ref}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="qp-theme-dark relative overflow-hidden">
      <div aria-hidden="true" className="absolute inset-y-0 right-0 w-[46%] hidden lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/sculpture-detail.webp"
          alt=""
          width={1200}
          height={1168}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-left-top opacity-80 [mask-image:linear-gradient(90deg,transparent_0%,#000_45%)]"
        />
      </div>
      <div className="relative qp-container qp-section">
        <div className="max-w-[620px] space-y-7">
          <h2 id="cta-title" className="qp-display-lg text-fg">
            Build for tomorrow.
            <br />
            <span className="hero-title-accent">Start today.</span>
          </h2>
          <p className="text-[17px] leading-relaxed text-fg-2">
            Connect your EVM wallet on Robinhood Chain to stake USDG into Steakhouse USDG, generate
            your local ML-DSA-44 key, and verify encrypted recovery backups.
          </p>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
            <PrimaryLink href="/app">Start earning</PrimaryLink>
            <a
              href="/docs"
              className="inline-flex items-center gap-1.5 text-[15px] font-medium text-fg underline decoration-fg/40 hover:decoration-fg underline-offset-[5px]"
            >
              Read the docs
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  return (
    <>
      <Hero />
      <ProductIntro />
      <EarnExperience />
      <SecurityChapter />
      <HowItWorks />
      <Transparency />
      <FinalCta />
    </>
  );
}
