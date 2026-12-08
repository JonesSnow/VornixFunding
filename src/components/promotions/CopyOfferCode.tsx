'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export function CopyOfferCode({ code }: { code: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return <button type="button" className="vx-offer-copy" onClick={async () => {
    try { await navigator.clipboard.writeText(code); setState('copied'); }
    catch { setState('failed'); }
  }} aria-label={`Copy offer code ${code}`}>
    {state === 'copied' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
    {state === 'copied' ? 'Copied' : state === 'failed' ? 'Select code to copy' : 'Copy code'}
  </button>;
}
