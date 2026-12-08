export const MONITORING_STALE_AFTER_MS = 90_000;

export function configuredMonitoringLoginGapSeconds(): number {
  const configured = Number(process.env.VORNIX_AGENT_POLL_SECONDS ?? 5);
  return Number.isInteger(configured) && configured >= 5 && configured <= 3600 ? configured : 5;
}

export function sequentialMonitoringCapacity(queuedAccounts: number, loginGapSeconds = configuredMonitoringLoginGapSeconds()) {
  const snapshotFreshnessSeconds = MONITORING_STALE_AFTER_MS / 1000;
  const minimumRotationSeconds = queuedAccounts * loginGapSeconds;
  return {
    queuedAccounts,
    loginGapSeconds,
    minimumRotationSeconds,
    snapshotFreshnessSeconds,
    exceedsFreshnessWindow: minimumRotationSeconds >= snapshotFreshnessSeconds,
  };
}

const liveStatuses = new Set(['HEALTHY', 'CONNECTED', 'SYNCHRONIZING']);

export function isMonitoringFresh(
  lastHeartbeat: Date | string | null | undefined,
  now: Date | number = Date.now(),
): boolean {
  if (!lastHeartbeat) return false;
  const heartbeatMs = lastHeartbeat instanceof Date ? lastHeartbeat.getTime() : Date.parse(lastHeartbeat);
  const nowMs = now instanceof Date ? now.getTime() : now;
  const ageMs = nowMs - heartbeatMs;
  return Number.isFinite(heartbeatMs) && Number.isFinite(nowMs) && ageMs >= 0 && ageMs <= MONITORING_STALE_AFTER_MS;
}

export function getEffectiveMonitoringStatus(
  status: string,
  lastHeartbeat: Date | string | null | undefined,
  now: Date | number = Date.now(),
): string {
  if (liveStatuses.has(status) && !isMonitoringFresh(lastHeartbeat, now)) return 'STALE';
  return status;
}
