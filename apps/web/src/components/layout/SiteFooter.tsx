import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { QapitumWordmark } from "@qapitum/ui";

const X_URL = "https://x.com/qapitum";
const GITHUB_ORG_URL = "https://github.com/Qapitum";
const GITHUB_REPO_URL = "https://github.com/Qapitum/qapitum";

function XIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function GitHubIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 1.5C6.201 1.5 1.5 6.201 1.5 12c0 4.639 3.008 8.574 7.181 9.963.525.097.717-.228.717-.506 0-.25-.01-1.078-.015-1.956-2.921.635-3.537-1.24-3.537-1.24-.478-1.213-1.167-1.536-1.167-1.536-.953-.652.072-.639.072-.639 1.055.074 1.61 1.083 1.61 1.083.937 1.606 2.459 1.142 3.058.873.095-.679.366-1.142.666-1.404-2.332-.266-4.784-1.166-4.784-5.189 0-1.146.41-2.084 1.081-2.818-.108-.266-.469-1.335.103-2.783 0 0 .882-.282 2.889 1.077A10.05 10.05 0 0 1 12 6.578c.893.004 1.792.121 2.632.354 2.005-1.359 2.885-1.077 2.885-1.077.574 1.448.213 2.517.105 2.783.673.734 1.08 1.672 1.08 2.818 0 4.033-2.456 4.92-4.796 5.18.377.325.713.966.713 1.947 0 1.405-.013 2.539-.013 2.884 0 .281.189.608.723.505C19.496 20.57 22.5 16.637 22.5 12c0-5.799-4.701-10.5-10.5-10.5Z" />
    </svg>
  );
}

interface FooterLink {
  href: string;
  label: string;
  external?: boolean;
}

const COLUMNS: Array<{ title: string; links: FooterLink[] }> = [
  {
    title: "Product",
    links: [
      { href: "/app", label: "Earn app" },
      { href: "/app/deposit", label: "Stake USDG" },
      { href: "/app/withdraw", label: "Withdraw" },
      { href: "/app/security", label: "Keys and backup" }
    ]
  },
  {
    title: "Protocol",
    links: [
      { href: "/protocol", label: "How it works" },
      { href: "/security", label: "Security" },
      { href: "/transparency", label: "Transparency" },
      { href: "/lab", label: "Cryptography lab" }
    ]
  },
  {
    title: "Resources",
    links: [
      { href: "/docs", label: "Docs" },
      { href: "/risks", label: "Risks" },
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" }
    ]
  },
  {
    title: "Community",
    links: [
      { href: X_URL, label: "X (@qapitum)", external: true },
      { href: GITHUB_ORG_URL, label: "GitHub", external: true },
      { href: GITHUB_REPO_URL, label: "Source code", external: true },
      { href: "/openapi.json", label: "OpenAPI spec", external: true }
    ]
  }
];

export function SiteFooter() {
  return (
    <footer className="qp-theme-dark border-t border-line">
      <div className="qp-container pt-16 pb-10">
        <div className="grid grid-cols-2 md:grid-cols-12 gap-x-6 gap-y-12">
          <div className="col-span-2 md:col-span-4 space-y-5">
            <QapitumWordmark markSize={32} />
            <p className="max-w-sm text-[14px] leading-relaxed text-fg-3">
              Non-custodial USDG vaults on Robinhood Chain, designed for post-quantum withdrawal
              authorization.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href={X_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Qapitum on X"
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[8px] border border-line hover:border-line-strong text-[13px] text-fg-2 hover:text-fg transition-colors"
              >
                <XIcon className="w-3.5 h-3.5" />
                <span>@qapitum</span>
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Qapitum repository on GitHub"
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[8px] border border-line hover:border-line-strong text-[13px] text-fg-2 hover:text-fg transition-colors"
              >
                <GitHubIcon className="w-4 h-4" />
                <span>GitHub</span>
              </a>
            </div>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title} className="md:col-span-2 space-y-4">
              <h2 className="text-[13px] font-normal tracking-normal text-fg-3">{col.title}</h2>
              <ul className="space-y-2.5 text-[14px]">
                {col.links.map((l) => (
                  <li key={l.href}>
                    {l.external ? (
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-fg-2 hover:text-fg transition-colors"
                      >
                        {l.label}
                        <ArrowUpRight className="w-3.5 h-3.5 text-fg-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link href={l.href} className="text-fg-2 hover:text-fg transition-colors">
                        {l.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 pt-6 border-t border-line space-y-4 text-[12.5px] leading-relaxed text-fg-3">
          <p className="max-w-3xl">
            Qapitum is non-custodial open-source software, not a bank, and does not take custody of
            funds. Yield is variable lending interest and not guaranteed; you can lose money.
            Post-quantum authorization does not remove stablecoin, lending, liquidity, contract,
            device or network risk. Not affiliated with Robinhood, Morpho, Global Dollar Network or
            Fireblocks Labs.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p>MIT licensed · Robinhood Chain 4663 · qapitum.tech</p>
            <div className="flex items-center gap-5">
              <a
                href={X_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-fg-3 hover:text-fg transition-colors"
              >
                x.com/qapitum
              </a>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-fg-3 hover:text-fg transition-colors"
              >
                github.com/Qapitum/qapitum
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
