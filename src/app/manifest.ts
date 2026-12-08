import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'VORNIX', short_name: 'VORNIX', description: 'Trading evaluations built around skill, discipline and consistency.',
    start_url: '/', display: 'standalone', background_color: '#0E1012', theme_color: '#0E1012',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/brand/vornix-avatar.png', sizes: '1080x1080', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
