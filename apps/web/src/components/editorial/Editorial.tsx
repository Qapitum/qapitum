import React from "react";
import Link from "next/link";

type Tone = "ok" | "accent" | "gold" | "neutral" | "bad";

const DOT: Record<Tone, string> = {
  ok: "bg-ok",
  accent: "bg-accent",
  gold: "bg-gold",
  neutral: "bg-fg-3",
  bad: "bg-bad"
};

const TEXT: Record<Tone, string> = {
  ok: "text-ok",
  accent: "text-accent",
  gold: "text-gold",
  neutral: "text-fg-2",
  bad: "text-bad"
};

export function StatusMark({ tone, children, className = "" }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-[13px] leading-none whitespace-nowrap ${TEXT[tone]} ${className}`}>
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${DOT[tone]}`} />
      {children}
    </span>
  );
}

export interface ChapterProps {
  id: string;
  index: string;
  eyebrow: string;
  title: React.ReactNode;
  intro?: React.ReactNode;
  children: React.ReactNode;
}

/** Numbered editorial chapter: index rail on the left, headline and lede on the right, content full width. */
export function Chapter({ id, index, eyebrow, title, intro, children }: ChapterProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 border-t border-line first:border-t-0 py-16 md:py-24">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 mb-10 md:mb-14">
        <p className="lg:col-span-4 self-start qp-eyebrow flex items-center gap-3 lg:pt-4">
          <span className="text-fg tabular-nums">{index}</span>
          <span aria-hidden="true" className="h-px w-8 bg-line-strong" />
          {eyebrow}
        </p>
        <div className="lg:col-span-8 space-y-5">
          <h2 id={`${id}-title`} className="qp-display-md text-fg max-w-[760px]">
            {title}
          </h2>
          {intro ? <div className="text-[17px] leading-[1.65] text-fg-2 max-w-[660px]">{intro}</div> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

export interface Fact {
  value: React.ReactNode;
  label: React.ReactNode;
  note?: React.ReactNode;
}

const FACT_CELL = [
  "pr-5 lg:pr-8",
  "border-l pl-5 lg:pl-8 lg:pr-8",
  "border-t lg:border-t-0 lg:border-l pr-5 lg:pl-8 lg:pr-8",
  "border-t border-l pl-5 lg:border-t-0 lg:pl-8"
];

/** Four headline figures separated by hairlines. */
export function FactStrip({ facts, className = "" }: { facts: Fact[]; className?: string }) {
  return (
    <dl className={`grid grid-cols-2 lg:grid-cols-4 border-t border-line ${className}`}>
      {facts.slice(0, 4).map((f, i) => (
        <div key={i} className={`flex flex-col-reverse justify-end gap-3 py-6 md:py-8 border-line ${FACT_CELL[i]}`}>
          <dt className="text-[13.5px] leading-snug text-fg-2">
            {f.label}
            {f.note ? <span className="block mt-1 text-[12.5px] text-fg-3">{f.note}</span> : null}
          </dt>
          <dd className="qp-figure text-fg">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface LedgerRow {
  label: React.ReactNode;
  sub?: React.ReactNode;
  value: React.ReactNode;
  status?: React.ReactNode;
}

/** Bank statement style rows: label, reference, status. */
export function Ledger({ rows, caption, className = "" }: { rows: LedgerRow[]; caption?: string; className?: string }) {
  return (
    <div className={`qp-panel overflow-hidden ${className}`}>
      {caption ? (
        <div className="px-5 md:px-7 py-3.5 border-b border-line bg-sunken qp-eyebrow">
          {caption}
        </div>
      ) : null}
      <ul className="divide-y divide-line">
        {rows.map((r, i) => (
          <li key={i} className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-6 px-5 md:px-7 py-5 md:items-center">
            <div className="md:col-span-4">
              <div className="text-[15px] text-fg">{r.label}</div>
              {r.sub ? <div className="mt-1 text-[13px] text-fg-3">{r.sub}</div> : null}
            </div>
            <div className="md:col-span-5 text-[14px] leading-relaxed text-fg-2 min-w-0">{r.value}</div>
            <div className="md:col-span-3 md:text-right">{r.status}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Next-step links that close a long document page. */
export function ContinueReading({ links }: { links: Array<{ href: string; eyebrow: string; title: string }> }) {
  return (
    <nav aria-label="Continue reading" className="border-t border-line py-16 md:py-20">
      <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="qp-panel qp-card-link group flex items-end justify-between gap-6 p-6 md:p-8 h-full">
              <span>
                <span className="qp-eyebrow block">{l.eyebrow}</span>
                <span className="mt-3 block text-[22px] md:text-[26px] leading-tight tracking-[-0.03em] text-fg">
                  {l.title}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="text-fg-3 text-[22px] leading-none transition-transform duration-200 group-hover:translate-x-1"
              >
                &rarr;
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
