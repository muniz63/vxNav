"use client";

import NumberFlow from "@number-flow/react";

/**
 * Odometer-style animated number (batch 3). Tabular figures keep the
 * width stable while digits roll; NumberFlow itself honours
 * prefers-reduced-motion (respectMotionPreference defaults to true),
 * jumping straight to the new value when the user opts out.
 */
export default function AnimatedNumber({
  value,
  suffix,
  pad2 = false,
  className,
}: {
  value: number;
  suffix?: string;
  /** Two-digit zero padding (clock hours/minutes). */
  pad2?: boolean;
  className?: string;
}) {
  return (
    <NumberFlow
      value={value}
      suffix={suffix}
      format={pad2 ? { minimumIntegerDigits: 2 } : undefined}
      className={`tabular-nums ${className ?? ""}`}
    />
  );
}
