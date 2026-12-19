"use client";

import { useState } from "react";

/**
 * A small button that copies `text`, then says "Copied" for two seconds.
 * If the browser refuses, it says so; the text stays there to copy by hand.
 */
export function CopyButton({
  text,
  label = "Copy link",
}: {
  text: string;
  label?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex min-h-11 shrink-0 items-center rounded-control border border-border bg-surface px-3 text-small font-medium text-accent transition-colors duration-150 hover:bg-accent-tint focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span aria-live="polite">
        {state === "copied"
          ? "Copied"
          : state === "failed"
            ? "Couldn't copy"
            : label}
      </span>
    </button>
  );
}
