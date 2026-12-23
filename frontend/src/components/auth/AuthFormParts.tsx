"use client";

import { forwardRef, useState } from "react";
import { Eye, EyeOff, WifiOff } from "lucide-react";
import { TextInput } from "@/components/ui/TextInput";

export const AuthErrorBanner = forwardRef<
  HTMLDivElement,
  { id: string; message: string }
>(function AuthErrorBanner({ id, message }, ref) {
  return (
    <div
      ref={ref}
      id={id}
      role="alert"
      className="mb-4 w-full rounded-2xl bg-danger-container px-4 py-3 text-center text-sm font-medium text-on-danger-container"
    >
      {message}
    </div>
  );
});

export function AuthOfflineBanner({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="mb-4 flex w-full items-center gap-2 rounded-2xl bg-warning-container px-4 py-3 text-sm text-on-warning-container"
    >
      <WifiOff size={16} className="shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

interface PasswordInputProps {
  id: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  enterKeyHint?: "next" | "done";
  ariaDescribedBy?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function PasswordInput({
  id,
  name,
  value,
  onChange,
  placeholder = "••••••••",
  autoComplete,
  enterKeyHint = "done",
  ariaDescribedBy,
  onFocus,
  onBlur,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <TextInput
        id={id}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pr-12"
        type={visible ? "text" : "password"}
        placeholder={placeholder}
        autoComplete={autoComplete}
        enterKeyHint={enterKeyHint}
        aria-describedby={ariaDescribedBy}
        onFocus={onFocus}
        onBlur={onBlur}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-on-surface-muted transition-colors hover:text-on-surface"
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}
