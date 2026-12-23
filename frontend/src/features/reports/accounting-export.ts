import type { AccountingExport } from "./accounting-workbook";

const WORKER_TIMEOUT_MS = 15_000;

async function runInWorker(input: AccountingExport): Promise<Blob> {
  const worker = new Worker(new URL("./accounting-export.worker.ts", import.meta.url));
  let timer: number | undefined;
  try {
    return await new Promise<Blob>((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error("Workbook worker timed out")), WORKER_TIMEOUT_MS);
      worker.onmessage = ({ data }: MessageEvent<{ blob?: Blob; error?: boolean }>) => {
        if (data?.blob) resolve(data.blob);
        else reject(new Error("Could not create the workbook"));
      };
      worker.onerror = () => reject(new Error("Could not start the workbook export"));
      worker.onmessageerror = () => reject(new Error("Could not read the workbook"));
      worker.postMessage(input);
    });
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
    worker.terminate();
  }
}

export async function exportAccountingWorkbook(input: AccountingExport): Promise<Blob> {
  if (typeof Worker !== "undefined") {
    try {
      return await runInWorker(input);
    } catch (workerError) {
      // Offline chunk misses or WebView worker limits can fail worker export;
      // fall back cleanly on the main thread so merchants can always download Excel.
      console.warn("Workbook worker failed; falling back to main thread:", workerError);
    }
  }
  return (await import("./accounting-workbook")).buildAccountingWorkbook(input);
}
