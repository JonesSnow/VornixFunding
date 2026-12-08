const EMAIL_OUTBOX_BATCH_SIZE = 50;
const EMAIL_OUTBOX_INTERVAL_MS = 30_000;
const workerGlobal = globalThis as typeof globalThis & { __vornixEmailOutboxWorker?: NodeJS.Timeout };

export function shouldStartEmailOutboxWorker(environment: NodeJS.ProcessEnv = process.env): boolean {
  const developmentServer = environment.NODE_ENV === 'development' && ['local', 'neon'].includes(environment.VORNIX_DATABASE_MODE?.trim().toLowerCase() ?? '');
  const productionServer = environment.NODE_ENV === 'production';
  const smtpReady = Boolean(environment.SMTP_USER?.trim() && environment.SMTP_APP_PASSWORD?.trim());

  return environment.NEXT_PHASE !== 'phase-production-build' && smtpReady && (developmentServer || productionServer);
}

export function startEmailOutboxWorker(processDueEmails: (limit: number) => Promise<unknown>) {
  if (workerGlobal.__vornixEmailOutboxWorker) return;

  const processDue = () => {
    void processDueEmails(EMAIL_OUTBOX_BATCH_SIZE).catch(() => {
      console.error('[VORNIX] Email outbox worker could not process due messages.');
    });
  };

  processDue();
  workerGlobal.__vornixEmailOutboxWorker = setInterval(processDue, EMAIL_OUTBOX_INTERVAL_MS);
  workerGlobal.__vornixEmailOutboxWorker.unref();
}
