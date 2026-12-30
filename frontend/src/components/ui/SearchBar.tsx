"use client";

import { useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  trailingAction?: ReactNode;
  autoFocus?: boolean;
  id?: string;
  className?: string;
  shape?: "default" | "segmented-start" | "segmented-middle" | "segmented-end" | "standalone";
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function SearchBar({
  value,
  onChange,
  placeholder,
  ariaLabel,
  onFocus,
  onBlur,
  onKeyDown,
  trailingAction,
  autoFocus,
  id,
  className = "",
  shape = "standalone",
  inputRef,
}: SearchBarProps) {
  const internalRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? internalRef;
  const [isFocused, setIsFocused] = useState(Boolean(autoFocus));
  const isCentered = !isFocused && !value;

  const SHAPE_CLASSES: Record<string, string> = {
    default: "rounded-full",
    standalone: "rounded-full",
    // Kept for API compatibility. Connected search controls now use spacing and
    // tonal containers rather than outlines or visually fused segments.
    "segmented-start": "rounded-[var(--radius-control)]",
    "segmented-middle": "rounded-[var(--radius-control)]",
    "segmented-end": "rounded-[var(--radius-control)]",
  };

  const handleClear = () => {
    onChange("");
    ref.current?.focus();
  };

  return (
    <div
      className={`relative flex h-[var(--search-height)] min-h-[var(--search-height)] w-full items-center ${SHAPE_CLASSES[shape] ?? SHAPE_CLASSES.default} bg-surface-container-high transition-colors duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] focus-within:bg-surface-container-highest focus-within:ring-2 focus-within:ring-brand-accent ${className}`}
    >
      <span
        aria-hidden
        data-testid="search-centered-prompt"
        data-centered={isCentered ? "true" : "false"}
        className={`pointer-events-none absolute inset-y-0 left-4 ${
          trailingAction ? "right-12" : "right-4"
        } flex items-center justify-center gap-2 text-[length:var(--font-size-search)] text-on-surface-muted transition-[opacity,transform] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] motion-reduce:transition-none ${
          isCentered ? "opacity-100 scale-100" : "opacity-0 scale-[0.98]"
        }`}
      >
        <Search size={18} className="shrink-0" aria-hidden />
        <span className="truncate">{placeholder}</span>
      </span>

      <Search
        size={18}
        data-testid="search-leading-icon"
        className={`search-bar-icon pointer-events-none absolute left-4 text-on-surface-muted transition-[opacity,transform] duration-[var(--motion-duration-short)] ease-[var(--easing-standard)] motion-reduce:transition-none ${
          isCentered ? "opacity-0 -translate-x-1" : "opacity-100 translate-x-0"
        }`}
        aria-hidden
      />

      <input
        ref={ref}
        id={id}
        type="search"
        aria-label={ariaLabel ?? placeholder}
        data-centered={isCentered ? "true" : "false"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => {
          setIsFocused(true);
          onFocus?.();
        }}
        onBlur={() => {
          setIsFocused(false);
          onBlur?.();
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={`search-bar-input h-[var(--search-height)] min-h-[var(--search-height)] min-w-0 flex-1 bg-transparent pl-[2.625rem] pr-3 text-[length:var(--font-size-search)] text-on-surface placeholder:text-[length:var(--font-size-search)] outline-none ${
          isCentered ? "placeholder:text-transparent" : "placeholder:text-on-surface-muted"
        }`}
      />

      {value || trailingAction ? (
        <div className="relative mr-2 flex shrink-0 items-center gap-1">
          {value ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear search"
              className="flex h-10 w-10 min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-on-surface-muted hover:bg-surface-container hover:text-on-surface active:scale-[0.98] active:bg-surface-container-highest transition-all duration-[var(--motion-duration-short)] ease-[var(--easing-standard)]"
            >
              <X size={16} aria-hidden />
            </button>
          ) : null}
          {trailingAction}
        </div>
      ) : null}
    </div>
  );
}
