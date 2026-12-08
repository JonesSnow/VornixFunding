const PAYMENT_CHECK_INTERVAL_MS = 30_000;
const workerGlobal = globalThis as typeof globalThis & { __vornixDirectWalletWorker?: NodeJS.Timeout; __vornixDirectWalletWorkerBusy?: boolean };

export function shouldStartDirectWalletWorker(environment: NodeJS.ProcessEnv = process.env): boolean {
  return environment.NEXT_PHASE !== 'phase-production-build';
}

export function startDirectWalletWorker(reconcile: (limit: number) => Promise<{ errors: number }>): void {
  if (workerGlobal.__vornixDirectWalletWorker) return;
  const processDue = () => {
    if (workerGlobal.__vornixDirectWalletWorkerBusy) return;
    workerGlobal.__vornixDirectWalletWorkerBusy = true;
    void reconcile(10).then((result) => {
      if (result.errors) console.error('[VORNIX] Direct wallet payment checks need retry.');
    }).catch(() => {
      console.error('[VORNIX] Direct wallet payment checks could not finish.');
    }).finally(() => { workerGlobal.__vornixDirectWalletWorkerBusy = false; });
  };
  processDue();
  workerGlobal.__vornixDirectWalletWorker = setInterval(processDue, PAYMENT_CHECK_INTERVAL_MS);
  workerGlobal.__vornixDirectWalletWorker.unref();
}
