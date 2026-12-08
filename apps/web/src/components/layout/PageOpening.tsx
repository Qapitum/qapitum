import React from "react";
import { FactStrip, type Fact } from "../editorial/Editorial";

const ART = {
  lattice: { src: "/images/lattice-column.webp", srcSet: "/images/lattice-column-1280.webp 1280w, /images/lattice-column.webp 2400w", position: "object-[88%_30%]" },
  ribbon: { src: "/images/security-sculpture.webp", srcSet: "/images/security-sculpture-1280.webp 1280w, /images/security-sculpture.webp 2400w", position: "object-[92%_45%]" }
} as const;

const ART_MASK = [
  "linear-gradient(90deg, transparent 0%, #000 48%)",
  "linear-gradient(180deg, #000 0%, #000 52%, transparent 94%)"
].join(", ");

interface PageOpeningProps {
  eyebrow: string;
  title: React.ReactNode;
  children?: React.ReactNode;
  badges?: React.ReactNode;
  art?: keyof typeof ART;
  facts?: Fact[];
  contents?: Array<{ href: string; label: string }>;
  aside?: React.ReactNode;
}

export function PageOpening({ eyebrow, title, children, badges, art, facts, contents, aside }: PageOpeningProps) {
  const artwork = art ? ART[art] : null;

  return (
    <section className="qp-theme-dark relative overflow-hidden">
      {artwork ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={artwork.src}
          srcSet={artwork.srcSet}
          sizes="64vw"
          alt=""
          aria-hidden="true"
          decoding="async"
          className={`qp-reveal pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[64%] object-cover md:block ${artwork.position}`}
          style={{
            maskImage: ART_MASK,
            WebkitMaskImage: ART_MASK,
            maskComposite: "intersect",
            WebkitMaskComposite: "source-in"
          }}
        />
      ) : null}

      <div className="qp-container relative pt-[133px] md:pt-[180px]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8">
          <div className="lg:col-span-7 max-w-[680px] space-y-6 qp-rise">
            <p className="qp-eyebrow">{eyebrow}</p>
            <h1 className="qp-display-lg text-fg">{title}</h1>
            {children ? <div className="qp-lede max-w-[580px]">{children}</div> : null}
            {badges ? <div className="flex flex-wrap gap-2 pt-1">{badges}</div> : null}
          </div>
          {aside ? <div className="lg:col-span-4 lg:col-start-9 self-end qp-rise">{aside}</div> : null}
        </div>

        {facts ? <FactStrip facts={facts} className="mt-16 md:mt-24" /> : <div className="h-16 md:h-24" />}
      </div>

      {contents ? (
        <nav aria-label="On this page" className="relative border-t border-line">
          <ol className="qp-container flex items-center gap-7 md:gap-10 h-14 overflow-x-auto whitespace-nowrap text-[13.5px]">
            {contents.map((c, i) => (
              <li key={c.href}>
                <a href={c.href} className="group inline-flex items-center gap-2.5 text-fg-2 hover:text-fg transition-colors">
                  <span className="font-mono text-[11.5px] text-fg-3 group-hover:text-fg-2 tabular-nums">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  {c.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
    </section>
  );
}
