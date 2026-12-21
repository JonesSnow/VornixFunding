import type { Metadata } from 'next';
import { Geist, Inter, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';

const display = Geist({ subsets: ['latin'], variable: '--font-heading', display: 'swap' });
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-mono', display: 'swap' });

function publicBaseUrl(): URL {
  for (const value of [process.env.NEXT_PUBLIC_APP_URL, process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined, process.env.NEXTAUTH_URL]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return url;
    } catch { /* Ignore an invalid optional site URL. */ }
  }
  return new URL('http://127.0.0.1:3002');
}

export const metadata: Metadata = {
  metadataBase: publicBaseUrl(),
  title: { default: 'VORNIX Funding | Prop Firm Trading Evaluations', template: '%s | VORNIX Funding' },
  description: 'Explore VORNIX Funding prop firm trading evaluations. Compare account sizes, programme fees, stage targets and risk rules before you start.',
  manifest: '/manifest.webmanifest',
  openGraph: { type: 'website', siteName: 'VORNIX Funding', title: 'VORNIX Funding | Prop Firm Trading Evaluations', description: 'Compare trading evaluation account sizes, fees, stage targets and published risk rules.', images: [{ url: '/brand/vornix-share.png', width: 1200, height: 630, alt: 'VORNIX Funding trading evaluations' }] },
  twitter: { card: 'summary_large_image', title: 'VORNIX Funding | Prop Firm Trading Evaluations', description: 'Compare trading evaluation account sizes, fees, stage targets and published risk rules.', images: ['/brand/vornix-share.png'] },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className={sans.variable + ' ' + display.variable + ' ' + mono.variable + ' font-sans antialiased'}>
        {children}
      </body>
    </html>
  );
}
