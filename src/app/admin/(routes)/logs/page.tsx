'use client';

import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, RefreshCw, Search, User, Shield, Settings } from 'lucide-react';
import { ActorType } from '@/types';

interface AuditLog {
  id: string;
  actorType: ActorType;
  userId: string | null;
  user: { id: string; name: string | null; email: string } | null;
  action: string;
  resource: string | null;
  resourceId: string | null;
  details: unknown;
  createdAt: string;
}

const actorLabels: Record<ActorType, string> = {
  [ActorType.USER]: 'User',
  [ActorType.ADMIN]: 'Admin',
  [ActorType.SYSTEM]: 'System',
  [ActorType.SERVICE]: 'Service',
};

const actorIcons: Record<ActorType, typeof User> = {
  [ActorType.USER]: User,
  [ActorType.ADMIN]: Shield,
  [ActorType.SYSTEM]: Settings,
  [ActorType.SERVICE]: Settings,
};

const getColor = (type: ActorType) => {
  switch (type) {
    case 'USER': return 'text-vornix-accent';
    case 'ADMIN': return 'text-vornix-success';
    case 'SYSTEM': return 'text-vornix-warning';
    case 'SERVICE': return 'text-vornix-text-secondary';
    default: return '';
  }
};


export default function AdminLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterActor, setFilterActor] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (filterActor !== 'ALL') params.set('actorType', filterActor);

      const response = await fetch(`/api/admin/logs?${params.toString()}&limit=100`, {
        credentials: 'include',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Audit logs could not be loaded.');
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Audit logs could not be loaded.');
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [filterActor]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const filtered = logs.filter((log) => [
    log.action, log.user?.name, log.user?.email, log.userId, log.resource, log.resourceId,
    log.details == null ? '' : JSON.stringify(log.details),
  ].filter(Boolean).join(' ').toLowerCase().includes(searchTerm.trim().toLowerCase()));

  return (
    <div className="mx-auto max-w-6xl space-y-10 py-5 sm:py-8">
      <header className="flex items-center justify-between border-b border-vornix-border pb-8">
        <div>
          <h1 className="font-display text-5xl font-medium tracking-tight">System logs</h1>
          <p className="mt-3 max-w-xl leading-8 text-vornix-text-secondary">Audit trail of system events and actions</p>
        </div>
        <Button variant="ghost" size="sm" onClick={fetchLogs} className="min-h-10 px-4">
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </header>

      {error && <p className="border-l-2 border-vornix-error pl-4 text-sm text-vornix-error" role="alert">{error}</p>}

      <div className="flex flex-col gap-4 mb-8 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-vornix-text-secondary" />
          <Input
            placeholder="Search by action, actor, or target..."
            aria-label="Search audit logs"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10 h-11"
          />
        </div>
        <select
          value={filterActor}
          onChange={(e) => setFilterActor(e.target.value)}
          className="h-11 px-3 rounded-lg border border-vornix-border-strong bg-vornix-surface text-vornix-foreground"
        >
          <option value="ALL">All Actors</option>
          <option value={ActorType.USER}>User</option>
          <option value={ActorType.ADMIN}>Admin</option>
          <option value={ActorType.SYSTEM}>System</option>
          <option value={ActorType.SERVICE}>Service</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-vornix-accent" />
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((log) => {
            const Icon = actorIcons[log.actorType as keyof typeof actorIcons] || Settings;
            return (
              <article key={log.id} className="rounded-lg border border-vornix-border bg-vornix-surface p-6 transition-colors hover:bg-white/[0.02]">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-vornix-foreground text-sm font-semibold">{log.action.replace(/_/g, ' ')}</h3>
                    <div className="flex items-center gap-4 mt-2 text-xs">
                      <span className="flex items-center gap-1">
                        <Icon className={`h-3 w-3 ${getColor(log.actorType)}`} />
                        {actorLabels[log.actorType]}: {log.user?.name || log.user?.email || log.userId || 'System'}
                      </span>
                      <span>Target: {[log.resource, log.resourceId].filter(Boolean).join(' / ') || '—'}</span>
                      <span>{new Date(log.createdAt).toLocaleString()}</span>
                    </div>
                  </div>
                </div>
                {log.details !== null && log.details !== undefined && Object.keys(Object(log.details)).length > 0 && (
                  <div className="mt-5 overflow-x-auto border border-vornix-border rounded-lg bg-vornix-bg-secondary p-3">
                    <pre className="text-xs leading-6 text-vornix-text-secondary">{JSON.stringify(log.details, null, 2)}</pre>
                  </div>
                )}
              </article>
            );
          })}
          {filtered.length === 0 && !loading && (
            <div className="text-center py-16 text-vornix-text-secondary">
              No logs found matching your criteria
            </div>
          )}
        </div>
      )}
    </div>
  );
}
