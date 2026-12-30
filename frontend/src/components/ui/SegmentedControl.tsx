"use client";

import { M3SegmentedButton } from "@/components/ui/M3SegmentedButton";

interface SegmentedControlOption {
  value: string;
  label: string;
  badgeCount?: number;
}

interface SegmentedControlProps {
  options: SegmentedControlOption[];
  selected: string;
  onChange: (value: string) => void;
  /** Compact changes spacing while preserving an accessible touch target. */
  size?: "compact" | "default";
  /** Accessible label for the group */
  ariaLabel?: string;
}

/**
 * Single M3 segmented control shared across views and reports.
 * Delegates directly to M3SegmentedButton so every tab switcher shares one pill grammar.
 */
export function SegmentedControl({
  options,
  selected,
  onChange,
  size = "default",
  ariaLabel = "View options",
}: SegmentedControlProps) {
  return (
    <M3SegmentedButton
      type="single"
      options={options}
      value={selected}
      onChange={onChange}
      size={size === "compact" ? "compact" : "large"}
      ariaLabel={ariaLabel}
      semanticRole="tab"
    />
  );
}
