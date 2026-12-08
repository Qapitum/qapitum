import React from "react";

export interface QapitumMarkProps {
  size?: number;
  className?: string;
}

/**
 * The original Qapitum raster brandmark with its black field lifted to transparency.
 * The chrome artwork itself is untouched and still reads best on dark surfaces.
 */
export function QapitumMark({ size = 32, className = "" }: QapitumMarkProps) {
  const px = size <= 32 ? 64 : size <= 64 ? 128 : 256;
  const src = `/images/qapitum-logo-alpha-${px}.webp`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      decoding="async"
      className={`shrink-0 select-none ${className}`}
    />
  );
}

export interface QapitumWordmarkProps {
  markSize?: number;
  subtitle?: string;
  className?: string;
}

/** Inline lockup: mark beside the wordmark, never stacked above a headline. */
export function QapitumWordmark({ markSize = 30, subtitle, className = "" }: QapitumWordmarkProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <QapitumMark size={markSize} />
      <span className="flex flex-col leading-none">
        <span className="text-[18px] font-medium tracking-[-0.02em] text-porcelain">Qapitum</span>
        {subtitle ? <span className="mt-1.5 text-[12px] text-silver">{subtitle}</span> : null}
      </span>
    </span>
  );
}
