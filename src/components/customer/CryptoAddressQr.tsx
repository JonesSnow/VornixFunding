'use client';

import { WalletCards } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

export function CryptoAddressQr({ address, payinExtraId }: { address: string; payinExtraId: string | null }) {
  return <div className="grid gap-5 border border-vornix-border bg-vornix-surface p-5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-center">
    <div className="flex flex-col items-center gap-3">
      <div className="flex min-h-48 min-w-48 items-center justify-center border border-vornix-border bg-white p-3 text-vornix-ink">
        {payinExtraId
          ? <div className="flex flex-col items-center gap-2 px-3 text-center text-xs" role="status">
              <WalletCards className="h-7 w-7" aria-hidden="true" />
              <span>Payment reference required</span>
            </div>
          : <QRCodeSVG value={address} size={176} level="M" marginSize={4} title='VORNIX receiving wallet address' />}
      </div>
      <p className="text-xs font-semibold text-vornix-text-secondary">Scan address</p>
    </div>
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Receiving wallet QR</p>
      <h3 className="mt-2 font-display text-xl">Check the network and amount</h3>
      <p className="mt-2 text-sm leading-6 text-vornix-text-secondary">
        This QR contains the address only. Confirm the exact amount, token and network above in your wallet before approving the transfer.
      </p>
    </div>
  </div>;
}