'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Database, Eye, Loader2, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2 } from 'lucide-react';
import { AccountSize, AccountSizeLabel, AccountSizeValue, AccountStatus, MonitoringStatus, ProductCategory } from '@/types';
import { selectVisibleAccounts } from '@/lib/accounts/inventory-view';
import { getRulebookCatalogue } from '@/lib/products/rulebook';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type AccountRecord = {
  id: string;
  accountId: string | null;
  broker: string;
  server: string;
  login: string;
  size: AccountSize;
  category: ProductCategory;
  currency: string;
  leverage: number | null;
  accountMode: string;
  status: AccountStatus;
  inventoryBlockedByEvaluation?: boolean;
  inventoryRecoverableDeletedOwner?: boolean;
  monitoringStatus: MonitoringStatus;
  lastVerifiedAt: string | null;
  verificationNote: string | null;
  customerId: string | null;
  assignedAt: string | null;
  lastHeartbeat: string | null;
  createdAt: string;
};

type RevealedCredentials = {
  password: string | null;
  previousPasswords: { id: string; password: string; replacedAt: string }[];
};

const sizesByCategory: Record<ProductCategory, AccountSize[]> = Object.fromEntries(
  Object.values(ProductCategory).map((category) => [
    category,
    getRulebookCatalogue().filter((product) => product.category === category).map((product) => product.size),
  ]),
) as Record<ProductCategory, AccountSize[]>;

const statusLabels: Record<AccountStatus, string> = {
  [AccountStatus.PENDING_VERIFICATION]: 'Pending verification',
  [AccountStatus.AVAILABLE]: 'Available',
  [AccountStatus.RESERVED]: 'Reserved',
  [AccountStatus.ASSIGNED]: 'Assigned',
  [AccountStatus.UNHEALTHY]: 'Needs attention',
  [AccountStatus.SUSPENDED]: 'Suspended',
  [AccountStatus.RETIRED]: 'Retired',
};

const categoryLabels: Record<ProductCategory, string> = {
  [ProductCategory.BEGINNER]: 'Beginner',
  [ProductCategory.PRO]: 'Pro',
  [ProductCategory.EXPERT]: 'Expert',
  [ProductCategory.DIRECT_FUNDED]: 'Direct-Funded',
};

function statusTone(status: AccountStatus) {
  if (status === AccountStatus.AVAILABLE) return 'border-vornix-success/40 bg-vornix-success/10 text-vornix-success';
  if (status === AccountStatus.UNHEALTHY || status === AccountStatus.SUSPENDED) return 'border-vornix-error/40 bg-vornix-error/10 text-vornix-error';
  if (status === AccountStatus.ASSIGNED) return 'border-vornix-accent/40 bg-vornix-accent/10 text-vornix-accent';
  return 'border-vornix-border bg-vornix-surface text-vornix-text-secondary';
}

function monitoringLabel(account: AccountRecord): string {
  if (account.status === AccountStatus.AVAILABLE && account.lastVerifiedAt) {
    return 'Health checked every 48h · trade monitoring starts on assignment';
  }
  if (account.status === AccountStatus.UNHEALTHY) return 'Not in rotation · reset or verification required';
  return account.monitoringStatus.toLowerCase();
}

const dateLabel = (value: string | null) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not yet';

export default function AdminAccountsPage() {
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [canRevealCredentials, setCanRevealCredentials] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState('');
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AccountStatus | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'ALL'>('ALL');
  const [sizeFilter, setSizeFilter] = useState<AccountSize | 'ALL'>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [leverageFilter, setLeverageFilter] = useState<'ALL' | 'WITH' | 'WITHOUT'>('ALL');
  const [assignmentFilter, setAssignmentFilter] = useState<'ALL' | 'ASSIGNED' | 'UNASSIGNED'>('ALL');
  const [sortBy, setSortBy] = useState<'size' | 'status' | 'lastSync' | 'created'>('lastSync');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [draft, setDraft] = useState({ accountId: '', broker: '', server: '', login: '', password: '', category: '' as ProductCategory | '', size: '' as AccountSize | '', currency: '', leverage: '' });
  const [editingAccount, setEditingAccount] = useState<AccountRecord | null>(null);
  const [editDraft, setEditDraft] = useState({ broker: '', server: '', category: '' as ProductCategory | '', size: '' as AccountSize | '', currency: '', leverage: '', password: '' });
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
const [deleteTarget, setDeleteTarget] = useState<AccountRecord | null>(null);
const [deleteError, setDeleteError] = useState('');
const deleteDialogRef = useRef<HTMLDialogElement>(null);
const editDialogRef = useRef<HTMLDialogElement>(null);
  const [credentialAccount, setCredentialAccount] = useState<AccountRecord | null>(null);
  const [credentialValues, setCredentialValues] = useState<RevealedCredentials | null>(null);
  const [credentialLoading, setCredentialLoading] = useState(false);
  const [credentialError, setCredentialError] = useState('');
  const credentialDialogRef = useRef<HTMLDialogElement>(null);
  const credentialViewVersion = useRef(0);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch('/api/admin/accounts', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load the demo inventory');
      setAccounts(result.accounts ?? []);
      setCanRevealCredentials(result.canRevealCredentials === true);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load the demo inventory');
      setAccounts([]);
      setCanRevealCredentials(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadAccounts(); }, [loadAccounts]);

  useEffect(() => {
    const dialog = editDialogRef.current;
    if (editingAccount && dialog && !dialog.open) dialog.showModal();
  }, [editingAccount]);

  useEffect(() => {
    const dialog = credentialDialogRef.current;
    if (credentialAccount && dialog && !dialog.open) dialog.showModal();
  }, [credentialAccount]);

  const currencies = useMemo(() => [...new Set(accounts.map((account) => account.currency))].sort(), [accounts]);
  const visibleAccounts = useMemo(() => selectVisibleAccounts(accounts, {
    search,
    status: statusFilter,
    category: categoryFilter,
    size: sizeFilter,
    currency: currencyFilter,
    leverage: leverageFilter,
    assignment: assignmentFilter,
    sortBy,
    sortDirection,
  }), [accounts, search, statusFilter, categoryFilter, sizeFilter, currencyFilter, leverageFilter, assignmentFilter, sortBy, sortDirection]);
  const editingAssignedFailed = Boolean(editingAccount?.customerId && editingAccount.status === AccountStatus.UNHEALTHY);

  const hasActiveFilters = search.trim() !== '' || statusFilter !== 'ALL' || categoryFilter !== 'ALL' ||
    sizeFilter !== 'ALL' || currencyFilter !== 'ALL' || leverageFilter !== 'ALL' || assignmentFilter !== 'ALL';

  function resetFilters() {
    setSearch('');
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
    setSizeFilter('ALL');
    setCurrencyFilter('ALL');
    setLeverageFilter('ALL');
    setAssignmentFilter('ALL');
  }

  const counts = useMemo(() => ({
    total: accounts.length,
    byStatus: Object.fromEntries(Object.values(AccountStatus).map((status) => [
      status,
      accounts.filter((account) => account.status === status && (status !== AccountStatus.AVAILABLE || !account.inventoryBlockedByEvaluation)).length,
    ])) as Record<AccountStatus, number>,
  }), [accounts]);

  async function submitAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', ...draft }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save the account');
      setNotice('Demo account saved. Start a health check so the MT5 agent can confirm the login, server and balance.');
      setDraft({ accountId: '', broker: '', server: '', login: '', password: '', category: '', size: '', currency: '', leverage: '' });
      await loadAccounts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save the account');
    } finally {
      setSaving(false);
    }
  }

  function openEditor(account: AccountRecord) {
    setEditError('');
    setEditDraft({
      broker: account.broker,
      server: account.server,
      category: account.category,
      size: account.size,
      currency: account.currency,
      leverage: account.leverage === null ? '' : String(account.leverage),
      password: '',
    });
    setEditingAccount(account);
  }

  async function revealCredentialHistory(account: AccountRecord) {
    const viewVersion = credentialViewVersion.current;
    setCredentialLoading(true);
    setCredentialError('');
    try {
      const response = await fetch(`/api/admin/accounts?reveal=${encodeURIComponent(account.id)}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not show saved passwords');
      if (credentialViewVersion.current === viewVersion) {
        setCredentialValues({ password: result.password ?? null, previousPasswords: result.previousPasswords ?? [] });
      }
    } catch (error) {
      if (credentialViewVersion.current === viewVersion) {
        setCredentialError(error instanceof Error ? error.message : 'Could not show saved passwords');
      }
    } finally {
      if (credentialViewVersion.current === viewVersion) setCredentialLoading(false);
    }
  }

  async function submitMetadataEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingAccount) return;
    setEditSaving(true);
    setEditError('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'edit', accountId: editingAccount.id, ...editDraft }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update this inventory record');
      editDialogRef.current?.close();
      setEditingAccount(null);
      setNotice(`${editingAccount.accountId ?? editingAccount.login} was updated. Start a health check to confirm it before the account returns to stock.`);
      await loadAccounts();
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Could not update this inventory record');
    } finally {
      setEditSaving(false);
    }
  }

  async function queueVerification(account: AccountRecord) {
    setWorkingId(account.id);
    setNotice('');
    setFormError('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', accountId: account.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not queue verification');
      setNotice('Health check queued. The account stays unavailable until the MT5 agent confirms the login, password and balance.');
      await loadAccounts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not queue verification');
    } finally {
      setWorkingId('');
    }
  }

  async function releaseAccount(account: AccountRecord) {
    const confirmed = window.confirm(
      `Reassign ${account.accountId ?? account.login}? First reset its MT5 balance to ${AccountSizeLabel[account.size]}. VORNIX will check the saved login and password, then confirm the balance before returning it to stock. MT5 history does not need to be erased.`,
    );
    if (!confirmed) return;
    setWorkingId(account.id);
    setNotice('');
    setFormError('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'release', accountId: account.id, confirmed: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'This account could not be released');
      setNotice(`${account.accountId ?? account.login} is queued for automatic MT5 login and balance verification. It stays unavailable until the check passes.`);
      await loadAccounts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'This account could not be released');
    } finally {
      setWorkingId('');
    }
  }

  async function deleteAccount(account: AccountRecord) {
    setDeleteTarget(account);
    setDeleteError('');
  }

  async function confirmDeleteAccount() {
    const account = deleteTarget;
    if (!account) return;
    setDeletingId(account.id);
    setDeleteError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', accountId: account.id, confirmed: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not delete this account');
      setNotice(`${account.accountId ?? account.login} was deleted permanently.`);
      setDeleteTarget(null);
      deleteDialogRef.current?.close();
      await loadAccounts();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete this account');
    } finally {
      setDeletingId('');
    }
  }

  async function closeDeletedOwnerEvaluations(account: AccountRecord) {
    if (!window.confirm(`Close the deleted customer's unfinished evaluation for ${account.login}? Its trading history stays recorded. The account will need its balance and login checked before reuse.`)) return;
    setWorkingId(account.id);
    setNotice('');
    setFormError('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'close-deleted-owner', accountId: account.id, confirmed: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not close the deleted customer evaluation');
      setNotice(`${account.login}: deleted customer's evaluation closed. ${account.customerId ? 'Reset its MT5 balance, then choose Reassign & verify.' : 'Refresh the stock health check before reuse if needed.'}`);
      await loadAccounts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not close the deleted customer evaluation');
    } finally {
      setWorkingId('');
    }
  }

  async function updateStatus(account: AccountRecord, status: AccountStatus) {
    setWorkingId(account.id);
    setNotice('');
    setFormError('');
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: account.id, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update account status');
      setNotice(`${account.accountId ?? account.login} is now ${statusLabels[status].toLowerCase()}.`);
      await loadAccounts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not update account status');
    } finally {
      setWorkingId('');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 py-5 sm:py-8">
      <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-vornix-accent">Operations · Trading infrastructure</p>
          <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">MT5 demo inventory</h1>
          <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Register demo accounts, then verify them with the local MetaTrader 5 desktop agent. Passwords are encrypted; only admins can reveal them.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void loadAccounts()} disabled={loading} className="min-h-11 px-5">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </Button>
      </header>

      <div className="flex gap-3 border-l-2 border-vornix-accent pl-5 text-sm leading-7 text-vornix-text-secondary">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-vornix-accent" aria-hidden="true" />
        Verification checks the saved login, password, server and account balance. Existing MT5 history does not block reuse.
      </div>

      <section aria-labelledby="account-recovery-title" className="border border-vornix-border bg-vornix-surface p-5 sm:p-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">After an evaluation fails</p>
        <h2 id="account-recovery-title" className="mt-2 font-display text-xl font-medium">Reset and reassign an account</h2>
        <ol className="mt-3 grid gap-x-8 gap-y-2 text-sm leading-6 text-vornix-text-secondary sm:grid-cols-3">
          <li><span className="mr-2 font-semibold text-vornix-text-primary">1.</span>Reset the account balance in MT5 to its listed size. Existing trade history can stay.</li>
          <li><span className="mr-2 font-semibold text-vornix-text-primary">2.</span>Use View passwords to check what VORNIX saved. If you changed the master password in MT5, open account details, enter the replacement, and save.</li>
          <li><span className="mr-2 font-semibold text-vornix-text-primary">3.</span>Choose <strong className="font-semibold text-vornix-text-primary">Reassign &amp; verify</strong>. The local agent checks the saved login, password, server and balance; only a passing account returns to stock.</li>
        </ol>
      </section>

      {loadError && <div role="alert" className="rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-5 text-sm text-vornix-error">{loadError}</div>}
      {formError && <div role="alert" className="flex gap-3 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-5 text-sm text-vornix-error"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{formError}</div>}
      {notice && <div role="status" className="flex gap-3 rounded-lg border border-vornix-success/30 bg-vornix-success/10 p-5 text-sm text-vornix-success"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{notice}</div>}

      <section aria-label="Inventory counts" className="grid grid-cols-2 border-l border-t border-vornix-border sm:grid-cols-4 py-1">
        {[
          { label: 'Registered', status: 'ALL' as const, value: counts.total },
          ...Object.values(AccountStatus).map((status) => ({ label: statusLabels[status], status, value: counts.byStatus[status] })),
        ].map((item) => <button
          key={item.label}
          type="button"
          aria-pressed={statusFilter === item.status}
          disabled={loading}
          onClick={() => item.status === 'ALL' ? resetFilters() : setStatusFilter(item.status)}
          className={`border-b border-r border-vornix-border bg-vornix-surface p-6 text-left transition-colors hover:bg-white/[0.02] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-vornix-accent ${statusFilter === item.status ? 'border-vornix-accent bg-vornix-accent/5' : ''}`}
        ><span className="block text-[10px] font-semibold uppercase tracking-wide text-vornix-text-tertiary">{item.label}</span><span className="mt-2 block font-display text-3xl font-semibold tabular-nums">{loading ? '—' : item.value}</span></button>)}
      </section>

      <section aria-labelledby="new-account-title" className="grid gap-9 border-y border-vornix-border py-10 lg:grid-cols-[0.65fr_1.35fr] lg:gap-18">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-text-tertiary">Add inventory</p>
          <h2 id="new-account-title" className="mt-3 font-display text-3xl font-medium">Register a demo account</h2>
          <p className="mt-4 text-sm leading-7 text-vornix-text-secondary">Choose the matching programme and size, then enter the MT5 login, server and master password. VORNIX encrypts the saved password for the local agent and emails it to the assigned customer.</p>
        </div>
        <form onSubmit={submitAccount} className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="inventory-id">Internal inventory reference <span className="font-normal text-vornix-text-tertiary">(optional)</span></Label><Input id="inventory-id" value={draft.accountId} onChange={(event) => setDraft({ ...draft, accountId: event.target.value })} maxLength={80} placeholder="Generated automatically if blank" className="h-11" /><p className="text-xs leading-5 text-vornix-text-tertiary">For your stock register; the MT5 login and server identify the broker account.</p></div>
          <div className="space-y-2"><Label htmlFor="inventory-broker">Broker label</Label><Input id="inventory-broker" value={draft.broker} onChange={(event) => setDraft({ ...draft, broker: event.target.value })} maxLength={100} required className="h-11" /></div>
          <div className="space-y-2"><Label htmlFor="inventory-server">MT5 server</Label><Input id="inventory-server" value={draft.server} onChange={(event) => setDraft({ ...draft, server: event.target.value })} maxLength={160} required className="h-11" /></div>
          <div className="space-y-2"><Label htmlFor="inventory-login">MT5 login</Label><Input id="inventory-login" value={draft.login} onChange={(event) => setDraft({ ...draft, login: event.target.value })} maxLength={64} autoComplete="off" required className="h-11" /></div>
          <div className="space-y-2"><Label htmlFor="inventory-password">MT5 demo password</Label><Input id="inventory-password" type="password" value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} maxLength={256} autoComplete="new-password" required className="h-11" /></div>
          <div className="space-y-2"><Label htmlFor="inventory-category">Programme category</Label><select id="inventory-category" value={draft.category} onChange={(event) => { const category = event.target.value as ProductCategory; setDraft({ ...draft, category, size: '' }); }} required className="h-11 w-full rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="" disabled>Select a category</option><option value={ProductCategory.BEGINNER}>Beginner</option><option value={ProductCategory.PRO}>Pro</option><option value={ProductCategory.EXPERT}>Expert</option><option value={ProductCategory.DIRECT_FUNDED}>Direct-Funded</option></select></div>
          <div className="space-y-2"><Label htmlFor="inventory-size">Account size</Label><select id="inventory-size" value={draft.size} onChange={(event) => setDraft({ ...draft, size: event.target.value as AccountSize })} required disabled={!draft.category} className="h-11 w-full rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="" disabled>Select a size</option>{(draft.category ? sizesByCategory[draft.category] : []).map((size) => <option key={size} value={size}>{AccountSizeLabel[size]}</option>)}</select>{draft.size && <p role="status" className="text-xs leading-5 text-vornix-text-tertiary">For {AccountSizeLabel[draft.size]}, the MT5 balance must be {draft.currency || 'USD'} {new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(AccountSizeValue[draft.size])} at first verification.</p>}</div>
          <div className="space-y-2"><Label htmlFor="inventory-currency">Account currency</Label><Input id="inventory-currency" value={draft.currency} onChange={(event) => setDraft({ ...draft, currency: event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) })} minLength={3} maxLength={3} pattern="[A-Z]{3}" placeholder="USD" required className="h-11" /></div>
          <div className="space-y-2"><Label htmlFor="inventory-leverage">Leverage (optional)</Label><Input id="inventory-leverage" type="number" min="1" max="10000" step="1" value={draft.leverage} onChange={(event) => setDraft({ ...draft, leverage: event.target.value })} placeholder="As shown in MT5" className="h-11" /></div>
          <Button type="submit" disabled={saving} className="min-h-12 sm:col-span-2 sm:justify-self-start px-6">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            {saving ? 'Saving account…' : 'Save as pending verification'}
          </Button>
        </form>
      </section>

      <section aria-labelledby="inventory-list-title">
        <div className="flex flex-col gap-5 border-b border-vornix-border pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-text-tertiary">Inventory records</p><h2 id="inventory-list-title" className="mt-3 font-display text-3xl font-medium">Accounts</h2></div>
          <div className="space-y-4">
            <div className="flex flex-col gap-2 rounded-lg border border-vornix-border-strong bg-vornix-surface p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-vornix-text-primary"><Database className="h-4 w-4 text-vornix-accent" aria-hidden="true" />Programme category</div>
              <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as ProductCategory | 'ALL')} aria-label="Filter by programme category" className="h-11 w-full rounded-lg border border-vornix-accent bg-vornix-surface px-3 text-sm font-medium sm:w-64"><option value="ALL">All categories</option>{Object.values(ProductCategory).map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}</select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="relative sm:col-span-2"><span className="sr-only">Search inventory</span><Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-vornix-text-tertiary" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search ID, login, server or account size" className="pl-10 h-11" /></label>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as AccountStatus | 'ALL')} aria-label="Filter by account status" className="h-11 rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="ALL">All statuses</option>{Object.values(AccountStatus).map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}</select>
            </div>
            <details className="mt-3 border border-vornix-border bg-vornix-bg-secondary p-4">
              <summary className="cursor-pointer text-sm font-medium text-vornix-text-primary">More filters and sorting</summary>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <select value={sizeFilter} onChange={(event) => setSizeFilter(event.target.value as AccountSize | 'ALL')} aria-label="Filter by account size" className="h-11 rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="ALL">All account sizes</option>{Object.values(AccountSize).map((size) => <option key={size} value={size}>{AccountSizeLabel[size]}</option>)}</select>
              <select value={currencyFilter} onChange={(event) => setCurrencyFilter(event.target.value)} aria-label="Filter by account currency" className="h-11 rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="ALL">All currencies</option>{currencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}</select>
              <select value={leverageFilter} onChange={(event) => setLeverageFilter(event.target.value as 'ALL' | 'WITH' | 'WITHOUT')} aria-label="Filter by leverage" className="h-11 rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="ALL">Any leverage</option><option value="WITH">Leverage recorded</option><option value="WITHOUT">Leverage not recorded</option></select>
              <select value={assignmentFilter} onChange={(event) => setAssignmentFilter(event.target.value as 'ALL' | 'ASSIGNED' | 'UNASSIGNED')} aria-label="Filter by assignment" className="h-11 rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="ALL">All assignments</option><option value="ASSIGNED">Assigned or reserved</option><option value="UNASSIGNED">Unassigned</option></select>
              <div className="flex gap-3">
                <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} aria-label="Sort inventory by" className="h-11 min-w-0 flex-1 rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm"><option value="lastSync">Sort: last sync</option><option value="size">Sort: account size</option><option value="status">Sort: status</option><option value="created">Sort: date added</option></select>
                <Button type="button" variant="outline" className="shrink-0 px-4" aria-label={`Sort ${sortDirection === 'desc' ? 'ascending' : 'descending'}`} onClick={() => setSortDirection((direction) => direction === 'desc' ? 'asc' : 'desc')}>{sortDirection === 'desc' ? '↓' : '↑'}</Button>
              </div>
              </div>
            </details>
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-vornix-text-tertiary">
              <p aria-live="polite">Showing {visibleAccounts.length} of {accounts.length} accounts</p>
              <Button type="button" variant="ghost" size="sm" onClick={resetFilters} disabled={!hasActiveFilters}>Clear filters</Button>
            </div>
          </div>
        </div>

        {loading ? <p role="status" className="py-10 text-sm text-vornix-text-secondary">Loading inventory…</p> : visibleAccounts.length === 0 ? (
          <div className="flex gap-3 border-b border-vornix-border py-10 text-sm text-vornix-text-secondary"><Database className="h-4 w-4 shrink-0" aria-hidden="true" />{accounts.length ? 'No accounts match these filters.' : 'No accounts are registered yet.'}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] border-b border-vornix-border text-left text-sm">
              <thead><tr className="border-b border-vornix-border text-xs uppercase tracking-wider text-vornix-text-tertiary"><th className="py-4 pr-5 font-medium">Inventory</th><th className="py-4 pr-5 font-medium">Account</th><th className="py-4 pr-5 font-medium">Programme fit</th><th className="py-4 pr-5 font-medium">State</th><th className="py-4 pr-5 font-medium">Last sync</th><th className="py-4 font-medium">Action</th></tr></thead>
              <tbody className="divide-y divide-vornix-border">
                {visibleAccounts.map((account) => (
                  <tr key={account.id} className="align-top">
                    <td className="py-5 pr-5"><p className="font-semibold">{account.accountId ?? '—'}</p><p className="mt-1 text-xs text-vornix-text-tertiary">Added {dateLabel(account.createdAt)}</p></td>
                    <td className="py-5 pr-5"><p className="font-medium">{account.login}</p><p className="mt-1 text-xs text-vornix-text-secondary">{account.broker} · {account.server}</p><p className="mt-1 text-xs text-vornix-text-tertiary">{account.currency}{account.leverage ? ` · 1:${account.leverage}` : ''}</p></td>
                    <td className="py-5 pr-5">{categoryLabels[account.category]}<p className="mt-1 text-xs text-vornix-text-secondary">{AccountSizeLabel[account.size]}</p></td>
                    <td className="py-5 pr-5"><span className={`inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold ${account.inventoryBlockedByEvaluation && account.status === AccountStatus.AVAILABLE ? 'border-vornix-error/40 bg-vornix-error/10 text-vornix-error' : statusTone(account.status)}`}>{account.inventoryBlockedByEvaluation && account.status === AccountStatus.AVAILABLE ? 'Review required' : statusLabels[account.status]}</span><p className="mt-2 text-xs text-vornix-text-tertiary">MT5 {account.accountMode.toLowerCase()} · {monitoringLabel(account)}</p>{account.inventoryBlockedByEvaluation && <p className="mt-1 max-w-52 text-xs leading-5 text-vornix-error">A linked evaluation is still open. Review it before this account can return to stock.</p>}{account.verificationNote && <p className="mt-1 max-w-52 text-xs leading-5 text-vornix-error">{account.verificationNote}</p>}</td>
                    <td className="py-5 pr-5 text-xs text-vornix-text-secondary"><p>{dateLabel(account.lastHeartbeat)}</p><p className="mt-1 text-vornix-text-tertiary">Verified {dateLabel(account.lastVerifiedAt)}</p></td>
                    <td className="py-5">
                      <div className="flex flex-wrap gap-2">
                        {canRevealCredentials && <Button type="button" size="sm" variant="outline" onClick={() => { credentialViewVersion.current += 1; setCredentialValues(null); setCredentialLoading(false); setCredentialError(''); setCredentialAccount(account); }}><Eye className="h-3.5 w-3.5" aria-hidden="true" /> View passwords</Button>}
                        {!account.inventoryBlockedByEvaluation && (account.status === AccountStatus.UNHEALTHY && Boolean(account.customerId) || ![AccountStatus.ASSIGNED, AccountStatus.RESERVED, AccountStatus.SUSPENDED, AccountStatus.RETIRED].includes(account.status)) && <Button type="button" size="sm" variant="outline" disabled={workingId === account.id} onClick={() => openEditor(account)}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> {account.customerId && account.status === AccountStatus.UNHEALTHY ? 'View / change password' : 'Edit details'}</Button>}
                        {!account.customerId && !account.inventoryBlockedByEvaluation && (account.status === AccountStatus.PENDING_VERIFICATION || account.status === AccountStatus.UNHEALTHY) && <Button type="button" size="sm" variant="outline" disabled={workingId === account.id} onClick={() => void queueVerification(account)}>{workingId === account.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />} {account.status === AccountStatus.UNHEALTHY ? 'Recheck health' : 'Start health check'}</Button>}
                        {account.inventoryBlockedByEvaluation && <Link href="/admin/evaluations" className="inline-flex h-8 items-center rounded-md border border-vornix-border px-3 text-xs font-medium hover:border-vornix-accent">Review evaluation</Link>}
                        {account.inventoryRecoverableDeletedOwner && <Button type="button" size="sm" variant="outline" disabled={workingId === account.id} onClick={() => void closeDeletedOwnerEvaluations(account)}>Close deleted owner &amp; unlock reset</Button>}
                        {account.status === AccountStatus.AVAILABLE && !account.inventoryBlockedByEvaluation && <Button type="button" size="sm" variant="outline" disabled={workingId === account.id} onClick={() => void updateStatus(account, AccountStatus.SUSPENDED)}>Suspend</Button>}
                        {account.status === AccountStatus.ASSIGNED && !account.inventoryBlockedByEvaluation && <Link href="/admin/evaluations" className="inline-flex h-8 items-center rounded-md border border-vornix-border px-3 text-xs font-medium hover:border-vornix-accent">Review evaluation</Link>}
                        {account.customerId && !account.inventoryBlockedByEvaluation && [AccountStatus.SUSPENDED, AccountStatus.UNHEALTHY].includes(account.status) && <Button type="button" size="sm" variant="outline" disabled={workingId === account.id} onClick={() => void releaseAccount(account)}>Reassign &amp; verify</Button>}
                        {account.status === AccountStatus.SUSPENDED && !account.customerId && !account.inventoryBlockedByEvaluation && <Button type="button" size="sm" variant="outline" disabled={workingId === account.id} onClick={() => void updateStatus(account, AccountStatus.PENDING_VERIFICATION)}>Request re-verification</Button>}
                        {!account.customerId && !account.inventoryBlockedByEvaluation && ![AccountStatus.RETIRED, AccountStatus.ASSIGNED, AccountStatus.SUSPENDED].includes(account.status) && <Button type="button" size="sm" variant="ghost" disabled={workingId === account.id} onClick={() => void updateStatus(account, AccountStatus.RETIRED)}>Retire</Button>}
                        {!account.customerId && !account.inventoryBlockedByEvaluation && [AccountStatus.PENDING_VERIFICATION, AccountStatus.AVAILABLE, AccountStatus.UNHEALTHY, AccountStatus.SUSPENDED].includes(account.status) && ![AccountStatus.ASSIGNED, AccountStatus.RESERVED].includes(account.status) && <Button type="button" size="sm" variant="outline" disabled={workingId === account.id || deletingId === account.id} onClick={() => void deleteAccount(account)} className="text-vornix-error">{workingId === account.id || deletingId === account.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />} Delete account</Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {credentialAccount && (
        <dialog ref={credentialDialogRef} aria-labelledby="credential-history-title" onClose={() => { credentialViewVersion.current += 1; setCredentialAccount(null); setCredentialValues(null); setCredentialError(''); }} className="m-auto max-h-[90vh] w-[min(36rem,calc(100vw-2rem))] border border-vornix-border bg-vornix-surface p-0 text-vornix-text shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] backdrop:bg-[#0A0E1A]/60">
          <div className="max-h-[90vh] overflow-y-auto p-6 sm:p-8">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Admin only · MT5 access</p>
            <h2 id="credential-history-title" className="mt-2 font-display text-2xl font-medium">Saved passwords</h2>
            <p className="mt-2 break-all text-sm text-vornix-text-secondary">{credentialAccount.login} · {credentialAccount.server}</p>
            <p className="mt-3 text-xs leading-5 text-vornix-text-tertiary">Previous passwords are recorded only when changed in VORNIX. Passwords replaced before this feature cannot be recovered.</p>
            {credentialError && <p role="alert" className="mt-5 text-sm text-vornix-error">{credentialError}</p>}
            {credentialValues ? (
              <div className="mt-6 space-y-4">
                <div className="border border-vornix-border bg-vornix-bg-secondary p-4"><p className="text-xs font-semibold uppercase tracking-wider text-vornix-text-tertiary">Latest saved password</p><p className="mt-2 break-all font-mono text-sm">{credentialValues.password || 'None saved'}</p></div>
                <h3 className="text-sm font-semibold">Earlier saved passwords</h3>
                {credentialValues.previousPasswords.length ? credentialValues.previousPasswords.map((entry) => <div key={entry.id} className="border-b border-vornix-border pb-3"><p className="text-xs text-vornix-text-tertiary">Replaced {dateLabel(entry.replacedAt)}</p><p className="mt-1 break-all font-mono text-sm">{entry.password}</p></div>) : <p className="text-sm text-vornix-text-tertiary">No earlier password was recorded.</p>}
              </div>
            ) : <div className="mt-6"><Button type="button" onClick={() => void revealCredentialHistory(credentialAccount)} disabled={credentialLoading}>{credentialLoading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}{credentialLoading ? 'Loading…' : 'Show saved passwords'}</Button></div>}
            <div className="mt-7 flex justify-end border-t border-vornix-border pt-5"><Button type="button" variant="outline" onClick={() => credentialDialogRef.current?.close()}>Close</Button></div>
          </div>
        </dialog>
      )}

      {deleteTarget && (
        <dialog ref={deleteDialogRef} aria-labelledby="delete-account-title" onClose={() => { deleteDialogRef.current?.close(); setDeleteTarget(null); setDeleteError(''); }} className="m-auto max-h-[90vh] w-[min(36rem,calc(100vw-2rem))] border border-vornix-border bg-vornix-surface p-0 text-vornix-text shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] backdrop:bg-[#0A0E1A]/60">
          <form onSubmit={(event) => { event.preventDefault(); void confirmDeleteAccount(); }} className="max-h-[90vh] overflow-y-auto p-8 sm:p-10">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-error">Irreversible inventory action</p>
            <h2 id="delete-account-title" className="mt-3 font-display text-3xl font-medium">Delete MT5 account permanently</h2>
            <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">{deleteTarget.accountId ?? deleteTarget.login} · {deleteTarget.broker} · {deleteTarget.server}</p>
            <div className="mt-6 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-5 text-sm text-vornix-error">
              <p className="font-semibold">This permanently removes the inventory record and its MT5 identifiers. This cannot be undone.</p>
              <p className="mt-2 text-xs leading-5 text-vornix-text-secondary">Only delete an account that has never been assigned, has no open evaluations, and no monitoring or trading history. For a linked account, use Retire instead.</p>
            </div>
            {deleteError && <p role="alert" className="mt-5 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-4 text-sm text-vornix-error">{deleteError}</p>}
            <div className="mt-8 flex flex-wrap justify-end gap-3 border-t border-vornix-border pt-6">
              <Button type="button" variant="outline" onClick={() => { deleteDialogRef.current?.close(); setDeleteTarget(null); setDeleteError(''); }} disabled={deletingId === deleteTarget?.id} className="min-h-11 px-5">Cancel</Button>
              <Button type="submit" disabled={deletingId === deleteTarget?.id} className="min-h-12 px-6 text-vornix-error">{deletingId === deleteTarget?.id ? 'Deleting…' : 'Delete permanently'}</Button>
            </div>
          </form>
        </dialog>
      )}

      {editingAccount && (
        <dialog ref={editDialogRef} aria-labelledby="edit-account-title" onClose={() => setEditingAccount(null)} className="m-auto max-h-[90vh] w-[min(44rem,calc(100vw-2rem))] border border-vornix-border bg-vornix-surface p-0 text-vornix-text shadow-[0_25px_50px_-12px_rgba(0,0,0,0.5)] backdrop:bg-[#0A0E1A]/60">
          <form onSubmit={submitMetadataEdit} className="max-h-[90vh] overflow-y-auto p-8 sm:p-10">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Inventory maintenance</p>
            <h2 id="edit-account-title" className="mt-3 font-display text-3xl font-medium">{editingAssignedFailed ? 'View or change master password' : 'Edit account details'}</h2>
            <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">{editingAccount.accountId ?? editingAccount.login} · {editingAssignedFailed ? 'Account details are locked while this assignment is failed. Enter a replacement password if it changed in MT5.' : 'Saving inventory details queues automatic MT5 verification.'}</p>
            {editError && <div role="alert" className="mt-6 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-4 text-sm text-vornix-error">{editError}</div>}
            <div className="mt-7 grid gap-5 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="edit-broker">Broker label</Label><Input id="edit-broker" value={editDraft.broker} onChange={(event) => setEditDraft({ ...editDraft, broker: event.target.value })} maxLength={100} required autoFocus className="h-11" disabled={editingAssignedFailed} /></div>
              <div className="space-y-2"><Label htmlFor="edit-server">MT5 server</Label><Input id="edit-server" value={editDraft.server} onChange={(event) => setEditDraft({ ...editDraft, server: event.target.value })} maxLength={160} required className="h-11" disabled={editingAssignedFailed} /></div>
              <div className="space-y-2"><Label htmlFor="edit-category">Programme category</Label><select id="edit-category" value={editDraft.category} onChange={(event) => { const category = event.target.value as ProductCategory; setEditDraft((current) => ({ ...current, category, size: sizesByCategory[category].includes(current.size as AccountSize) ? current.size : '' })); }} required className="h-11 w-full rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm" disabled={editingAssignedFailed}>{Object.values(ProductCategory).filter((category) => sizesByCategory[category].length > 0).map((category) => <option key={category} value={category}>{categoryLabels[category]}</option>)}</select></div>
              <div className="space-y-2"><Label htmlFor="edit-size">Account size</Label><select id="edit-size" value={editDraft.size} onChange={(event) => setEditDraft({ ...editDraft, size: event.target.value as AccountSize })} required className="h-11 w-full rounded-lg border border-vornix-border-strong bg-vornix-surface px-3 text-sm" disabled={editingAssignedFailed}><option value="" disabled>Select a size</option>{(editDraft.category ? sizesByCategory[editDraft.category] : []).map((size) => <option key={size} value={size}>{AccountSizeLabel[size]}</option>)}</select></div>
              <div className="space-y-2"><Label htmlFor="edit-currency">Account currency</Label><Input id="edit-currency" value={editDraft.currency} onChange={(event) => setEditDraft({ ...editDraft, currency: event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) })} minLength={3} maxLength={3} pattern="[A-Z]{3}" required className="h-11" disabled={editingAssignedFailed} /></div>
              <div className="space-y-2"><Label htmlFor="edit-leverage">Leverage (optional)</Label><Input id="edit-leverage" type="number" min="1" max="10000" step="1" value={editDraft.leverage} onChange={(event) => setEditDraft({ ...editDraft, leverage: event.target.value })} className="h-11" disabled={editingAssignedFailed} /></div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="edit-password">{editingAssignedFailed ? 'New master password (optional)' : 'Replace master password (optional)'}</Label>
                <Input id="edit-password" type="password" value={editDraft.password} onChange={(event) => setEditDraft({ ...editDraft, password: event.target.value })} maxLength={256} autoComplete="new-password" required={editingAssignedFailed} className="h-11" />
                <p className="text-xs leading-5 text-vornix-text-tertiary">{editingAssignedFailed ? 'Enter the new password only if you changed it in MT5. Reassignment keeps the current password when this is blank.' : 'Leave blank to keep the saved password. Any replacement is encrypted before saving.'}</p>
              </div>
            </div>
            <div className="mt-8 flex flex-wrap justify-end gap-3 border-t border-vornix-border pt-6">
              <Button type="button" variant="outline" onClick={() => editDialogRef.current?.close()} disabled={editSaving} className="min-h-11 px-5">Cancel</Button>
              <Button type="submit" disabled={editSaving || (!editingAssignedFailed && !editDraft.size) || (editingAssignedFailed && !editDraft.password)} className="min-h-12 px-6">{editSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}{editSaving ? 'Saving…' : editingAssignedFailed ? 'Save new password' : 'Save and verify'}</Button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
