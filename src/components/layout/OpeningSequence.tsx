'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';

const STORAGE_KEY = 'vornix-opening-seen';

export function OpeningSequence() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setVisible(false); return; }
    try {
      if (window.sessionStorage.getItem(STORAGE_KEY)) { setVisible(false); return; }
      window.sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Browsers with restricted storage can still show the sequence.
    }
    const timer = window.setTimeout(() => setVisible(false), 2300);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;
  return <div className="vx-opening" role="status" aria-label="Welcome to VORNIX">
    <div className="vx-opening-grid" aria-hidden="true" />
    <svg className="vx-opening-curve" viewBox="0 0 1000 320" preserveAspectRatio="none" aria-hidden="true"><path d="M-20 235 C120 225 165 295 285 245 S410 115 530 172 S660 280 750 158 S870 35 1020 80" /></svg>
    <div className="vx-opening-content">
      <div className="vx-opening-track" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      <span className="vx-opening-kicker">TRADING AS A PROFESSION</span>
      <Image src="/brand/vornix-logo.svg" alt="VORNIX" width={480} height={98} priority className="vx-opening-logo" />
      <p>Skill. Discipline. Opportunity.</p>
      <span className="vx-opening-progress" aria-hidden="true"><i /></span>
    </div>
    <button type="button" className="vx-opening-skip" onClick={() => setVisible(false)}>Skip intro</button>
  </div>;
}
