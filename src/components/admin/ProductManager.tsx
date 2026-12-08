'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowDownToLine, ArrowUpRight, CheckCircle2, Loader2, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { AccountSize, AccountSizeLabel, EvaluationStage, OverallLossType, ProductCategory, type Product } from '@/types';
import { getRulebookCatalogue, getRulebookProduct } from '@/lib/products/rulebook';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type StageDraft = {
  name: string;
  target: string;
  dailyLoss: string;
  overallLoss: string;
  overallLossType: string;
  tradingDays: string;
};

const sizesByCategory: Record<ProductCategory, AccountSize[]> = Object.fromEntries(
  Object.values(ProductCategory).map((item) => [
    item,
    getRulebookCatalogue().filter((product) => product.category === item).map((product) => product.size),
  ]),
) as Record<ProductCategory, AccountSize[]>;

const categoryNames: Record<ProductCategory, string> = {
  [ProductCategory.BEGINNER]: 'Beginner',
  [ProductCategory.PRO]: 'Pro',
  [ProductCategory.EXPERT]: 'Expert',
  [ProductCategory.DIRECT_FUNDED]: 'Direct Funded',
};

function stageDrafts(category: ProductCategory, size: AccountSize): StageDraft[] {
  return (getRulebookProduct(category, size)?.stages ?? []).map((stage) => ({
    name: stage.name,
    target: String(stage.target),
    dailyLoss: String(stage.dailyLoss),
    overallLoss: String(stage.overallLoss),
    overallLossType: stage.overallLossType,
    tradingDays: String(stage.tradingDays),
  }));
}

function numberValue(value: string): number {
  return value.trim() ? Number(value) : Number.NaN;
}

function formatFee(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export function ProductManager({ canPublish }: { canPublish: boolean }) {
  const initialTemplate = getRulebookProduct(ProductCategory.PRO, AccountSize.K10);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [viewArchived, setViewArchived] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [category, setCategory] = useState<ProductCategory>(ProductCategory.PRO);
  const [size, setSize] = useState<AccountSize>(AccountSize.K10);
  const [name, setName] = useState(initialTemplate?.name ?? '');
  const [currency, setCurrency] = useState('USD');
  const [price, setPrice] = useState(String(initialTemplate?.price ?? ''));
  const [rewardShare, setRewardShare] = useState(String(initialTemplate?.rewardShare ?? ''));
  const [directDailyLimit, setDirectDailyLimit] = useState('4');
  const [directOverallLimit, setDirectOverallLimit] = useState('6');
  const [stageRules, setStageRules] = useState<StageDraft[]>(stageDrafts(ProductCategory.PRO, AccountSize.K10));

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`/api/admin/products${viewArchived ? '?archived=true' : ''}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not load product drafts');
      setProducts(result.products ?? []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load product drafts');
    } finally {
      setLoading(false);
    }
  }, [viewArchived]);

  useEffect(() => { void loadProducts(); }, [loadProducts]);

  function changeCategory(nextCategory: ProductCategory) {
    const nextSize = sizesByCategory[nextCategory].includes(size) ? size : sizesByCategory[nextCategory][0];
    applyTemplate(nextCategory, nextSize);
  }

  function changeSize(nextSize: AccountSize) {
    applyTemplate(category, nextSize);
  }

  function applyTemplate(nextCategory: ProductCategory, nextSize: AccountSize) {
    const template = getRulebookProduct(nextCategory, nextSize);
    setCategory(nextCategory);
    setSize(nextSize);
    if (!template) return;
    setName(template.name);
    setCurrency(template.currency);
    setPrice(String(template.price));
    setRewardShare(String(template.rewardShare));
    setDirectDailyLimit(String(template.dailyDrawdown));
    setDirectOverallLimit(String(template.maxLoss));
    setStageRules(stageDrafts(nextCategory, nextSize));
  }

  function updateStage(index: number, field: keyof StageDraft, value: string) {
    setStageRules((current) => current.map((stage, position) => position === index ? { ...stage, [field]: value } : stage));
  }

  function startEditing(product: Product) {
    if (product.isPublished || product.archivedAt) return;
    setEditingProductId(product.id);
    setCategory(product.category);
    setSize(product.size);
    setName(product.name);
    setCurrency(product.currency);
    setPrice(String(product.price));
    setRewardShare(String(product.rewardShare));
    setDirectDailyLimit(String(product.dailyDrawdown));
    setDirectOverallLimit(String(product.maxLoss));
    setStageRules(product.stages.map((stage) => ({
      name: stage.name,
      target: String(stage.target),
      dailyLoss: String(stage.dailyLoss),
      overallLoss: String(stage.overallLoss),
      overallLossType: stage.overallLossType,
      tradingDays: String(stage.tradingDays),
    })));
    setFormError('');
    setNotice('');
    window.requestAnimationFrame(() => {
      document.getElementById('draft-form-title')?.scrollIntoView({ behavior: 'auto', block: 'start' });
      document.getElementById('product-name')?.focus({ preventScroll: true });
    });
  }

  function cancelEditing() {
    setEditingProductId(null);
    applyTemplate(ProductCategory.PRO, AccountSize.K10);
    setFormError('');
    setNotice('');
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    const payload = {
      name,
      category,
      size,
      currency,
      price: numberValue(price),
      profitTarget: stageRules.length ? numberValue(stageRules[0]?.target ?? '') : null,
      dailyDrawdown: stageRules.length ? numberValue(stageRules[0]?.dailyLoss ?? '') : numberValue(directDailyLimit),
      maxLoss: stageRules.length ? numberValue(stageRules[0]?.overallLoss ?? '') : numberValue(directOverallLimit),
      rewardShare: numberValue(rewardShare),
      stages: stageRules.map((stage, index) => ({
        ...stage,
        stage: [EvaluationStage.ONE, EvaluationStage.TWO, EvaluationStage.THREE, EvaluationStage.FOUR][index],
        target: numberValue(stage.target),
        dailyLoss: numberValue(stage.dailyLoss),
        overallLoss: numberValue(stage.overallLoss),
        overallLossType: stage.overallLossType,
        tradingDays: numberValue(stage.tradingDays),
      })),
    };

    try {
      const response = await fetch('/api/admin/products', {
        method: editingProductId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingProductId ? { id: editingProductId, ...payload } : payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || (editingProductId ? 'Could not update product draft' : 'Could not save product draft'));
      setNotice(editingProductId
        ? `${result.product.name} draft changes were saved. It remains private.`
        : `${result.product.name} was saved as a draft. It is not visible in the public catalogue.`);
      setEditingProductId(null);
      applyTemplate(ProductCategory.PRO, AccountSize.K10);
      await loadProducts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save product draft');
    } finally {
      setSaving(false);
    }
  }

  async function togglePublished(product: Product) {
    const next = !product.isPublished;
    const termsApproved = next && window.confirm(`Publish “${product.name}” using the finalized VORNIX rulebook terms? Customers can purchase with a supported direct-wallet stablecoin when a receiving address is configured. If no matching verified demo account is ready, a paid order will wait for preparation.`);
    if (next && !termsApproved) return;
    setNotice('');
    setLoadError('');
    try {
      const response = await fetch('/api/admin/products', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: product.id, isPublished: next, ...(next ? { termsApproved: true } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update publication status');
      setNotice(next ? `${product.name} is now visible in the public catalogue.` : `${product.name} was removed from the public catalogue.`);
      await loadProducts();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not update publication status');
    }
  }

  return (
    <div className="space-y-12">
      <header className="flex flex-col gap-5 border-b border-vornix-border pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-4xl font-medium tracking-[-0.03em] sm:text-5xl">Products and rules</h1>
          <p className="mt-3 max-w-2xl leading-7 text-vornix-text-secondary">Manage simulated MT5 programs, account sizes, fees and rules. Published offers can be purchased when direct-wallet checkout is configured. Paid orders without verified stock enter the preparation queue.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void loadProducts()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
        </Button>
      </header>

      <section aria-labelledby="draft-form-title" className="grid gap-8 xl:grid-cols-[0.7fr_1.3fr] xl:gap-16">
        <div>
          <h2 id="draft-form-title" className="font-display text-2xl font-medium">{editingProductId ? 'Edit program draft' : 'Create a program draft'}</h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-vornix-text-secondary">{editingProductId ? 'Changes stay private. A draft with evaluation or order history cannot be edited.' : 'Program, account size, fee and stage values start from the finalized VORNIX rulebook.'}</p>
          <p className="mt-6 border-t border-vornix-border pt-5 text-xs leading-5 text-vornix-text-tertiary">Direct-Funded has no evaluation target or stage. Its loss limits, risk caps and reward eligibility terms are stored with the program; reward transfers are inactive in the demo-only release.</p>
        </div>

        <form onSubmit={handleSave} className="space-y-7">
          {formError && <div role="alert" className="flex gap-3 border border-vornix-error/30 bg-vornix-error-bg p-3 text-sm leading-6 text-vornix-error"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{formError}</div>}
          {notice && <div role="status" className="flex gap-3 border border-vornix-success/30 bg-vornix-success/10 p-3 text-sm leading-6 text-vornix-success"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="product-name">Program name</Label><Input id="product-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></div>
            <div className="space-y-2">
              <Label htmlFor="product-category">Category</Label>
              <select id="product-category" value={category} onChange={(event) => changeCategory(event.target.value as ProductCategory)} className="h-10 w-full rounded-md border border-vornix-border-strong bg-vornix-surface px-3 text-sm text-vornix-foreground">
                <option value={ProductCategory.BEGINNER}>Beginner</option>
                <option value={ProductCategory.PRO}>Pro</option>
                <option value={ProductCategory.EXPERT}>Expert</option>
                <option value={ProductCategory.DIRECT_FUNDED}>Direct-Funded</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="product-size">Simulated account size</Label>
              <select id="product-size" value={size} onChange={(event) => changeSize(event.target.value as AccountSize)} className="h-10 w-full rounded-md border border-vornix-border-strong bg-vornix-surface px-3 text-sm text-vornix-foreground">
                {sizesByCategory[category].map((item) => <option key={item} value={item}>{AccountSizeLabel[item]}</option>)}
              </select>
            </div>
            <div className="space-y-2"><Label htmlFor="program-currency">Fee currency</Label><Input id="program-currency" value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))} minLength={3} maxLength={3} pattern="[A-Z]{3}" autoComplete="off" required /></div>
            <div className="space-y-2"><Label htmlFor="program-fee">{category === ProductCategory.DIRECT_FUNDED ? 'Program fee' : 'Evaluation fee'}</Label><Input id="program-fee" inputMode="decimal" type="number" min="0.01" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} required /></div>
            <div className="space-y-2"><Label htmlFor="reward-share">Reward share (%)</Label><Input id="reward-share" inputMode="decimal" type="number" min="1" max="100" step="0.01" value={rewardShare} onChange={(event) => setRewardShare(event.target.value)} required /></div>
          </div>

          {category === ProductCategory.DIRECT_FUNDED && (
            <div className="grid gap-4 border-y border-vornix-border py-5 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="direct-daily-loss">Daily loss limit (%)</Label><Input id="direct-daily-loss" type="number" min="0.01" max="100" step="0.01" value={directDailyLimit} onChange={(event) => setDirectDailyLimit(event.target.value)} required /></div>
              <div className="space-y-2"><Label htmlFor="direct-overall-loss">Overall loss limit (%)</Label><Input id="direct-overall-loss" type="number" min="0.01" max="100" step="0.01" value={directOverallLimit} onChange={(event) => setDirectOverallLimit(event.target.value)} required /></div>
              <p className="text-sm leading-6 text-vornix-text-secondary sm:col-span-2">No evaluation target or stage applies. The private rulebook preview shows separate exposure and reward eligibility terms.</p>
            </div>
          )}

          {stageRules.length > 0 && <div className="space-y-5">
            <div className="border-b border-vornix-border pb-3"><h3 className="font-semibold">Stage rules</h3><p className="mt-1 text-sm text-vornix-text-secondary">The stage count follows the selected program path.</p></div>
            {stageRules.map((stage, index) => (
              <fieldset key={index} className="grid gap-4 border-b border-vornix-border pb-6 sm:grid-cols-2">
                <legend className="mb-4 font-semibold">Stage {index + 1}</legend>
                <div className="space-y-2"><Label htmlFor={`stage-${index}-target`}>Profit target (%)</Label><Input id={`stage-${index}-target`} type="number" inputMode="decimal" min="0.01" max="100" step="0.01" value={stage.target} onChange={(event) => updateStage(index, 'target', event.target.value)} required /></div>
                <div className="space-y-2"><Label htmlFor={`stage-${index}-daily`}>Daily loss limit (%)</Label><Input id={`stage-${index}-daily`} type="number" inputMode="decimal" min="0.01" max="100" step="0.01" value={stage.dailyLoss} onChange={(event) => updateStage(index, 'dailyLoss', event.target.value)} required /></div>
                <div className="space-y-2"><Label htmlFor={`stage-${index}-overall`}>Overall loss limit (%)</Label><Input id={`stage-${index}-overall`} type="number" inputMode="decimal" min="0.01" max="100" step="0.01" value={stage.overallLoss} onChange={(event) => updateStage(index, 'overallLoss', event.target.value)} required /></div>
                <div className="space-y-2"><Label htmlFor={`stage-${index}-method`}>Overall loss method</Label><select id={`stage-${index}-method`} value={stage.overallLossType} onChange={(event) => updateStage(index, 'overallLossType', event.target.value)} required className="h-10 w-full rounded-md border border-vornix-border-strong bg-vornix-surface px-3 text-sm text-vornix-foreground"><option value="" disabled>Select a method</option><option value={OverallLossType.STATIC}>Static</option><option value={OverallLossType.TRAILING}>Trailing</option></select></div>
                <div className="space-y-2"><Label htmlFor={`stage-${index}-days`}>Minimum trading days</Label><Input id={`stage-${index}-days`} type="number" min="1" max="365" step="1" value={stage.tradingDays} onChange={(event) => updateStage(index, 'tradingDays', event.target.value)} required /></div>
              </fieldset>
            ))}
          </div>}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={saving} className="min-h-12">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingProductId ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {saving ? 'Saving draft…' : editingProductId ? 'Save draft changes' : 'Save as private draft'}
            </Button>
            {editingProductId && <Button type="button" variant="outline" className="min-h-12" onClick={cancelEditing}><X className="h-4 w-4" aria-hidden="true" />Cancel editing</Button>}
          </div>
        </form>
      </section>

      <section aria-labelledby="products-list-title" className="border-t border-vornix-border pt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h2 id="products-list-title" className="font-display text-2xl font-medium">{viewArchived ? 'Archived products' : 'Configured products'}</h2><p className="mt-2 text-sm text-vornix-text-secondary">Checkout requires a public receiving wallet address. Matching verified demo stock is assigned after payment confirmation; otherwise the paid order waits for stock. Monitoring starts at assignment.</p></div>
          <Button type="button" variant="outline" onClick={() => setViewArchived((value) => !value)}>{viewArchived ? 'View active products' : 'View archived products'}</Button>
          {canPublish && <p className="text-xs text-vornix-text-tertiary">Only complete products that match the finalized rulebook can be published.</p>}
        </div>

        {loadError ? (
          <div role="alert" className="mt-6 border border-vornix-error/30 bg-vornix-error-bg p-4 text-sm text-vornix-error">{loadError}</div>
        ) : loading ? (
          <p role="status" className="mt-6 text-sm text-vornix-text-secondary">Loading configured products…</p>
        ) : products.length === 0 ? (
          <p className="mt-6 border-y border-vornix-border py-8 text-sm text-vornix-text-secondary">No product drafts have been saved yet.</p>
        ) : (
          <ul className="mt-6 divide-y divide-vornix-border border-y border-vornix-border">
            {products.map((product) => (
              <li key={product.id} className="grid gap-4 py-5 sm:grid-cols-[1.1fr_0.7fr_0.6fr_0.7fr_auto] sm:items-center">
                <div><p className="font-semibold">{product.name}</p><p className="mt-1 text-xs text-vornix-text-tertiary">{categoryNames[product.category]} · {AccountSizeLabel[product.size]}</p></div>
                <p className="text-sm text-vornix-text-secondary">{formatFee(product.price, product.currency)}</p>
                <p className="text-sm text-vornix-text-secondary">{product.stages.length === 0 ? 'No evaluation stage' : `${product.stages.length} stages`}</p>
                <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${product.isPublished ? 'bg-vornix-success/10 text-vornix-success' : 'bg-vornix-secondary-bg text-vornix-text-secondary'}`}>{product.archivedAt ? 'Archived' : product.isPublished ? 'Published' : 'Draft'}</span>
                <div className="flex flex-wrap gap-2">
                  {!product.isPublished && !product.archivedAt && <Button type="button" variant="outline" size="sm" onClick={() => startEditing(product)}><Pencil className="h-4 w-4" aria-hidden="true" />Edit draft</Button>}
                  {canPublish && !product.archivedAt && <Button type="button" variant="outline" size="sm" onClick={() => void togglePublished(product)}>{product.isPublished ? <><ArrowDownToLine className="h-4 w-4" aria-hidden="true" /> Unpublish</> : <><ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Publish</>}</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
