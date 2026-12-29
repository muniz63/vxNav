"use client";

import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";

/**
 * Switch with a springy knob (batch 5, Animate UI style): the knob
 * stretches slightly while travelling and settles with a soft bounce.
 * Honours prefers-reduced-motion by jumping straight to the end state.
 */
export default function ElasticSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative flex h-6 w-11 shrink-0 items-center rounded-full px-0.5 transition-colors duration-200 cursor-pointer ${
        checked ? "bg-violet-600" : "bg-zinc-300 dark:bg-zinc-700"
      }`}
    >
      <m.span
        layout={!reduceMotion}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { type: "spring", stiffness: 500, damping: 28, mass: 0.7 }
        }
        className={`h-5 w-5 rounded-full bg-white shadow ${checked ? "ml-auto" : "ml-0"}`}
      />
    </button>
  );
}
