import { NextResponse } from 'next/server';
import { getPrisma } from '@/lib/prisma';
import { isMonitoringFresh, MONITORING_STALE_AFTER_MS, sequentialMonitoringCapacity } from '@/lib/monitoring/freshness';
import { monitoringQueueWhere } from '@/lib/monitoring/agent-queue';

export async function GET() {
  const prisma = getPrisma();
  if (!prisma) {
    return NextResponse.json({ status: 'unavailable', database: 'disconnected', agent: null, checkedAt: new Date().toISOString() }, { status: 503 });
  }

  try {
    const now = new Date();
    const cutoff = new Date(now.getTime() - MONITORING_STALE_AFTER_MS);
    const [agent, queuedAccounts, [reports]] = await Promise.all([
      prisma.monitoringAgent.findFirst({ orderBy: { lastHeartbeat: 'desc' } }),
      prisma.mT5Account.count({ where: monitoringQueueWhere() }),
      prisma.$queryRaw<{ stale: number }[]>`
        SELECT count(*)::int AS stale FROM "MT5Account" a
        WHERE a.status = 'ASSIGNED' AND a."customerId" IS NOT NULL
          AND EXISTS (SELECT 1 FROM "Evaluation" e WHERE e."accountId" = a.id AND e.status = 'ACTIVE')
          AND NOT EXISTS (
            SELECT 1 FROM "AccountSnapshot" s WHERE s."accountId" = a.id AND s."terminalConnected"
              AND s.timestamp BETWEEN greatest(${cutoff}::timestamp, a."assignedAt") AND ${now}::timestamp
          )`,
    ]);
    const capacity = sequentialMonitoringCapacity(queuedAccounts);
    const ageSeconds = agent ? Math.max(0, Math.floor((Date.now() - agent.lastHeartbeat.getTime()) / 1000)) : null;
    const agentFresh = agent ? isMonitoringFresh(agent.lastHeartbeat) : false;
    const agentOperational = agentFresh && Boolean(agent) &&
      ['HEALTHY', 'SYNCHRONIZING'].includes(agent?.status ?? '') && agent?.errorCount === 0;
    const healthy = agentOperational && !capacity.exceedsFreshnessWindow && reports.stale === 0;
    return NextResponse.json({
      status: healthy ? 'healthy' : 'degraded',
      database: 'connected',
      staleAssignedAccounts: reports.stale,
      capacity,
      agent: agent ? {
        id: agent.agentId,
        version: agent.version,
        status: agentFresh ? agent.status : 'STALE',
        lastHeartbeat: agent.lastHeartbeat,
        ageSeconds,
        accountsMonitored: agent.accountsMonitored,
        errorCount: agent.errorCount,
      } : null,
      checkedAt: new Date().toISOString(),
    }, { status: healthy ? 200 : 503 });
  } catch {
    return NextResponse.json({ status: 'unavailable', database: 'disconnected', agent: null, checkedAt: new Date().toISOString() }, { status: 503 });
  }
}
