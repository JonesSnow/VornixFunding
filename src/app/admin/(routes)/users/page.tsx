'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Search, Loader2, Trash2, User as UserIcon } from 'lucide-react';
import { UserRole } from '@/types';
import Link from 'next/link';

const roleLabels: Record<UserRole, string> = {
  [UserRole.SUPER_ADMIN]: 'Super Admin',
  [UserRole.ADMIN]: 'Admin',
  [UserRole.SUPPORT]: 'Support',
  [UserRole.RISK_ANALYST]: 'Risk Analyst',
  [UserRole.VIEWER]: 'Viewer',
  [UserRole.CUSTOMER]: 'Customer',
};

interface User {
  id: string;
  email: string;
  name?: string | null;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
  linkedRecordCount: number;
  currentEvaluation: null | {
    id: string; status: string; phase: string; name: string; size: string; stageName: string;
    qualifyingDays: number; requiredDays: number | null; targetProgress: number | null;
  };
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [suspendingId, setSuspendingId] = useState<string | null>(null);
  const [canManageRoles, setCanManageRoles] = useState(false);
  const [canDeleteUsers, setCanDeleteUsers] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchUsers();
  }, []);

  async function fetchUsers() {
    setLoading(true);
    try {
      const response = await fetch('/api/admin/users', {
        credentials: 'include',
      });
      if (response.ok) {
        const data = await response.json();
        setUsers(data.users);
        setCanManageRoles(data.canManageRoles === true);
        setCanDeleteUsers(data.canDeleteUsers === true);
      } else {
        const data = await response.json();
        setError(data.error || 'User records could not be loaded.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'User records could not be loaded.');
    }
    setLoading(false);
  }

  const filteredUsers = users.filter(user =>
    user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (user.name || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  async function updateUserRole(userId: string, newRole: UserRole) {
    setUpdating(true);
    setError('');
    try {
      const response = await fetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ id: userId, role: newRole }),
      });
      if (response.ok) {
        const data = await response.json();
        setUsers((current) => current.map((user) => user.id === userId ? { ...user, ...data.user, linkedRecordCount: user.linkedRecordCount } : user));
      } else {
        const error = await response.json();
        setError(error.error || 'Failed to update user');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to update user');
    } finally {
      setUpdating(false);
    }
  }

  async function deleteUser(userId: string) {
    const user = users.find((entry) => entry.id === userId);
    if (!user || !window.confirm(`Remove access and personal details for ${user.email}? Unfinished evaluations will be cancelled and their trading accounts held for reset. Orders, payment history and audit records will be retained.`)) return;
    setDeletingId(userId);
    setError('');
    try {
      const response = await fetch(`/api/admin/users?id=${userId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (response.ok) {
        setUsers((current) => current.filter((user) => user.id !== userId));
      } else {
        const error = await response.json();
        setError(error.error || 'Failed to delete user');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to delete user');
    } finally {
      setDeletingId(null);
    }
  }

  async function suspendEvaluation(user: User) {
    const evaluation = user.currentEvaluation;
    if (!evaluation || evaluation.status !== 'ACTIVE') return;
    const reason = window.prompt(`Reason for suspending ${user.email}'s active evaluation (shown in the audit record):`);
    if (reason === null) return;
    if (reason.trim().length < 10 || reason.trim().length > 500) {
      setError('Enter a suspension reason between 10 and 500 characters.');
      return;
    }
    if (!window.confirm(`Suspend this evaluation for ${user.email}? This pauses the evaluation and emails the customer. It does not record a rule breach or fail the evaluation.`)) return;
    setSuspendingId(user.id);
    setError('');
    try {
      const response = await fetch('/api/admin/evaluations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
        body: JSON.stringify({ evaluationId: evaluation.id, status: 'SUSPENDED', notes: reason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Evaluation could not be suspended.');
      await fetchUsers();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Evaluation could not be suspended.');
    } finally {
      setSuspendingId(null);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl py-10">
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-vornix-accent" />
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 py-5 sm:py-8">
      <header className="flex flex-col gap-5 border-b border-vornix-border pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Operations · Users</p>
          <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Users</h1>
          <p className="mt-4 max-w-2xl leading-8 text-vornix-text-secondary">Manage user accounts and roles</p>
        </div>
      </header>

      {error && <p className="text-sm text-vornix-error" role="alert">{error}</p>}
      {!canManageRoles && <p className="text-sm text-vornix-text-secondary">Staff roles are managed by super administrators. Customer removal keeps business history while removing personal sign-in access.</p>}

      <section className="rounded-lg border border-vornix-border bg-vornix-surface p-8 sm:p-10">
        <div className="flex items-center justify-between gap-4 mb-7">
          <div>
            <h2 className="font-display text-2xl font-medium">All users</h2>
            <p className="text-sm text-vornix-text-secondary">{users.length} total users</p>
          </div>
        </div>

        <div className="mb-6">
          <div className="relative">
            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-vornix-text-secondary" aria-hidden="true" />
            <Input
              placeholder="Search by email or name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 h-11"
            />
          </div>
        </div>

        <div className="space-y-4">
          {filteredUsers.map(user => (
            <div key={user.id} className="border-b border-vornix-border py-5 first:border-t">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-vornix-accent/20 bg-vornix-accent/5">
                    <UserIcon className="h-5 w-5 text-vornix-accent" />
                  </div>
                  <div>
                    <p className="font-medium text-vornix-foreground">{user.name || user.email}</p>
                    <p className="text-sm text-vornix-text-secondary">{user.email}</p>
                    <p className="text-xs text-vornix-text-tertiary">Joined {new Date(user.createdAt).toLocaleDateString()}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                  <div className="text-right">
                    <Badge variant="outline" className="text-[11px]">{roleLabels[user.role] || user.role}</Badge>
                    <p className="mt-1 text-xs text-vornix-text-tertiary">{new Date(user.updatedAt).toLocaleDateString()}</p>
                  </div>
                  {(canManageRoles || canDeleteUsers) && <div className="flex items-center gap-3">
                    {canManageRoles && <label><span className="sr-only">Role for {user.name || user.email}</span><select value={user.role} onChange={(event) => void updateUserRole(user.id, event.target.value as UserRole)} disabled={updating || deletingId === user.id} className="h-9 max-w-40 rounded-md border border-vornix-border bg-vornix-surface px-2 text-xs">{Object.values(UserRole).map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}</select></label>}
                    {canDeleteUsers && <>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 gap-2 px-3 text-vornix-error hover:bg-vornix-error/10"
                      onClick={() => void deleteUser(user.id)}
                      disabled={deletingId === user.id || (!canManageRoles && user.role !== UserRole.CUSTOMER)}
                      title={(!canManageRoles && user.role !== UserRole.CUSTOMER) ? 'Only a super administrator may remove staff accounts' : 'Remove user access and anonymize personal details'}
                    >
                      {deletingId === user.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}<span>Delete</span>
                    </Button>
                    </>}
                  </div>}
                </div>
              </div>
              <div className="mt-4 sm:ml-14">
                {user.currentEvaluation ? <div className="max-w-2xl rounded-md border border-vornix-border bg-vornix-surface px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium">{user.currentEvaluation.name} · {user.currentEvaluation.size}</span>
                    <span className="flex flex-wrap items-center gap-3 text-xs text-vornix-text-secondary">{user.currentEvaluation.status} · {user.currentEvaluation.stageName}<Link href={`/admin/evaluations?search=${encodeURIComponent(user.currentEvaluation.id)}`} className="font-semibold text-vornix-accent underline underline-offset-4">Review</Link>{user.currentEvaluation.status === 'ACTIVE' && <button type="button" onClick={() => void suspendEvaluation(user)} disabled={suspendingId === user.id} className="font-semibold text-vornix-warning underline underline-offset-4 disabled:opacity-50">{suspendingId === user.id ? 'Suspending…' : 'Suspend evaluation'}</button>}</span>
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-vornix-border" role="progressbar" aria-label={`${user.name || user.email} target progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(user.currentEvaluation.targetProgress ?? 0)}><div className="h-full rounded-full bg-vornix-accent" style={{ width: `${user.currentEvaluation.targetProgress ?? 0}%` }} /></div>
                    <span className="whitespace-nowrap text-xs tabular-nums text-vornix-text-secondary">{user.currentEvaluation.targetProgress === null ? '—' : `${Math.round(user.currentEvaluation.targetProgress)}% target`} · {user.currentEvaluation.qualifyingDays}{user.currentEvaluation.requiredDays === null ? '' : `/${user.currentEvaluation.requiredDays} days`}</span>
                  </div>
                </div> : <p className="text-xs text-vornix-text-tertiary">No active evaluation</p>}
              </div>
            </div>
          ))}
          {filteredUsers.length === 0 && !loading && (
            <div className="text-center py-12 text-vornix-text-secondary">
              No users found matching your search
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
