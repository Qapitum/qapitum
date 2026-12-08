"use client";

import React from "react";
import { usePathname } from "next/navigation";

/** The homepage composes its own dark and paper chapters; every other route sits on paper. */
export function ThemedMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname().replace(/\/+$/, "") || "/";
  const theme = pathname === "/" ? "qp-theme-dark" : "qp-theme-light";
  return <main className={`${theme} relative flex-1`}>{children}</main>;
}
