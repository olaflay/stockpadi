// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BarcodeScanner } from "../BarcodeScanner";

const scannerState = vi.hoisted(() => ({
  decodeError: null as Error | null,
  onDecode: null as ((result: { getText: () => string } | null, error?: unknown) => void) | null,
}));

vi.mock("@zxing/library", () => ({
  BarcodeFormat: {
    EAN_13: "EAN_13", EAN_8: "EAN_8", UPC_A: "UPC_A", UPC_E: "UPC_E",
    CODE_128: "CODE_128", CODE_39: "CODE_39", ITF: "ITF", CODABAR: "CODABAR", QR_CODE: "QR_CODE",
  },
  BrowserMultiFormatReader: class {
    timeBetweenDecodingAttempts = 0;
    decodeFromConstraints(
      _constraints: unknown,
      _video: unknown,
      callback: (result: { getText: () => string } | null, error?: unknown) => void,
    ) {
      if (scannerState.decodeError) return Promise.reject(scannerState.decodeError);
      scannerState.onDecode = callback;
      return Promise.resolve();
    }
    reset() {
      scannerState.onDecode = null;
    }
  },
  ChecksumException: class extends Error {},
  DecodeHintType: { POSSIBLE_FORMATS: "POSSIBLE_FORMATS" },
  FormatException: class extends Error {},
  NotFoundException: class extends Error {},
}));

describe("BarcodeScanner", () => {
  afterEach(() => {
    cleanup();
    scannerState.decodeError = null;
    scannerState.onDecode = null;
    vi.useRealTimers();
  });

  it("offers a visible, context-labelled back action that returns to the calling screen", () => {
    const onCancel = vi.fn();
    render(
      <BarcodeScanner
        onResult={vi.fn()}
        onCancel={onCancel}
        backLabel="Back to products"
      />
    );

    const backButton = screen.getByRole("button", { name: "Back to products" });
    expect(backButton).toHaveTextContent("Back to products");
    expect(backButton.closest(".fixed")?.parentElement).toBe(document.body);
    fireEvent.click(backButton);
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("owns focus while open, handles Escape, and restores the scan trigger", async () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Scan";
    document.body.appendChild(trigger);
    trigger.focus();
    const onCancel = vi.fn();
    const { unmount } = render(<BarcodeScanner onResult={vi.fn()} onCancel={onCancel} />);
    const backButton = screen.getByRole("button", { name: "Back" });

    await waitFor(() => expect(backButton).toHaveFocus());
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
    unmount();
    expect(trigger).toHaveFocus();
    trigger.remove();
  });

  it("recovers cleanly when camera access fails and notifies the user", async () => {
    scannerState.decodeError = new Error("NotAllowedError");
    const onCancel = vi.fn();
    render(<BarcodeScanner onResult={vi.fn()} onCancel={onCancel} backLabel="Back to sell" />);

    expect(await screen.findByText("Camera could not start. Check camera permission, then try again.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to sell" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("debounces rapid duplicate barcode reads while allowing subsequent scans after cooldown", async () => {
    vi.useFakeTimers();
    const onResult = vi.fn();
    render(<BarcodeScanner onResult={onResult} onCancel={vi.fn()} />);

    expect(scannerState.onDecode).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-30T10:00:00.000Z"));
    scannerState.onDecode?.({ getText: () => "5901234123457" });
    expect(onResult).toHaveBeenCalledTimes(1);

    // Same barcode within 1200ms cooldown is ignored
    vi.advanceTimersByTime(600);
    scannerState.onDecode?.({ getText: () => "5901234123457" });
    expect(onResult).toHaveBeenCalledTimes(1);

    // Different barcode within 500ms of first scan allowed once past 500ms window
    scannerState.onDecode?.({ getText: () => "4006381333931" });
    expect(onResult).toHaveBeenCalledTimes(2);

    // Repeating second barcode after 1200ms cooldown succeeds
    vi.advanceTimersByTime(1250);
    scannerState.onDecode?.({ getText: () => "4006381333931" });
    expect(onResult).toHaveBeenCalledTimes(3);
  });
});
