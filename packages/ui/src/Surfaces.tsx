"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: "obsidian" | "elevated" | "chromatic" | "warning";
  padding?: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
}

/** Solid bordered surface. Tone names are kept for API compatibility. */
export function GlassCard({
  tone = "obsidian",
  padding = "md",
  interactive = false,
  className = "",
  children,
  ...rest
}: GlassCardProps) {
  const toneClass =
    tone === "warning" ? "qp-card-warning" : tone === "chromatic" ? "qp-card-emphasis" : "qp-card";

  const padClass =
    padding === "none" ? "" : padding === "sm" ? "p-4" : padding === "lg" ? "p-6 md:p-8" : "p-5 md:p-6";

  return (
    <div className={`${toneClass} ${interactive ? "qp-card-link" : ""} ${padClass} ${className}`} {...rest}>
      {children}
    </div>
  );
}

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export function GlassButton({
  variant = "primary",
  size = "md",
  className = "",
  children,
  disabled,
  ...rest
}: GlassButtonProps) {
  const sizeStyles =
    size === "sm"
      ? "h-9 px-3.5 text-[13.5px] rounded-[8px]"
      : size === "lg"
        ? "h-12 px-6 text-[15px] rounded-[10px]"
        : "h-10 px-4.5 text-[14px] rounded-[9px]";

  const variantStyles =
    variant === "primary"
      ? "qp-btn-primary font-medium"
      : variant === "secondary"
        ? "qp-btn-secondary font-medium"
        : variant === "danger"
          ? "bg-bad-soft text-bad border border-bad/35 hover:border-bad/60 font-medium"
          : "bg-transparent text-fg font-medium underline decoration-fg/30 hover:decoration-fg underline-offset-[5px] !px-1";

  return (
    <button
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeStyles} ${variantStyles} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface GlassBadgeProps {
  tone?: "demo" | "testnet" | "mainnet" | "verified" | "amber" | "neutral";
  children: React.ReactNode;
  className?: string;
}

export function GlassBadge({ tone = "neutral", children, className = "" }: GlassBadgeProps) {
  const toneMap: Record<NonNullable<GlassBadgeProps["tone"]>, { box: string; dot: string }> = {
    demo: { box: "border-accent/35 text-accent bg-accent-soft", dot: "bg-accent" },
    testnet: { box: "border-gold/40 text-gold bg-gold-soft", dot: "bg-gold" },
    mainnet: { box: "border-ok/35 text-ok bg-ok-soft", dot: "bg-ok" },
    verified: { box: "border-accent/35 text-accent bg-accent-soft", dot: "bg-accent" },
    amber: { box: "border-gold/40 text-gold bg-gold-soft", dot: "bg-gold" },
    neutral: { box: "border-line text-fg-2 bg-sunken", dot: "bg-fg-3" }
  };
  const t = toneMap[tone];

  return (
    <span
      className={`inline-flex items-center gap-2 h-7 px-2.5 rounded-[6px] border text-[12px] font-medium leading-none ${t.box} ${className}`}
    >
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />
      {children}
    </span>
  );
}

export interface GlassStatTileProps {
  label: string;
  value: string;
  unit?: string;
  caption?: string;
  accent?: "default" | "sapphire" | "amber" | "emerald";
}

export function GlassStatTile({ label, value, unit, caption, accent = "default" }: GlassStatTileProps) {
  const valueColor = accent === "emerald" ? "text-ok" : "text-fg";

  return (
    <GlassCard padding="md" className="flex flex-col justify-between gap-6 min-h-[148px]">
      <span className="text-[13px] text-fg-3">{label}</span>
      <div>
        <div className="flex items-baseline gap-1.5 tabular-nums">
          <span className={`text-[30px] md:text-[34px] leading-none font-normal tracking-[-0.03em] ${valueColor}`}>
            {value}
          </span>
          {unit ? <span className="text-[13px] text-fg-3">{unit}</span> : null}
        </div>
        {caption ? <div className="mt-2.5 text-[12.5px] leading-relaxed text-fg-3">{caption}</div> : null}
      </div>
    </GlassCard>
  );
}

export interface HexDataPillProps {
  value: string;
  label?: string;
  headChars?: number;
  tailChars?: number;
  href?: string;
}

export function HexDataPill({ value, label, headChars = 8, tailChars = 6, href }: HexDataPillProps) {
  const [copied, setCopied] = useState(false);

  const short =
    value.length > headChars + tailChars + 3 ? `${value.slice(0, headChars)}...${value.slice(-tailChars)}` : value;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <span className="inline-flex items-center gap-2 h-8 px-2.5 rounded-[6px] bg-sunken border border-line font-mono text-[12px] text-fg">
      {label ? <span className="text-fg-3">{label}</span> : null}
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-fg/25 hover:decoration-fg">
          {short}
        </a>
      ) : (
        <span>{short}</span>
      )}
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy hex value"
        className="text-fg-3 hover:text-fg transition-colors cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5 text-ok" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </span>
  );
}
