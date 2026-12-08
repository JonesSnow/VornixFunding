const isDevelopment = process.env.NODE_ENV === 'development';

export default {
  distDir: process.env.NEXT_DIST_DIR || (isDevelopment ? '.next-dev' : '.next'),
  devIndicators: false,
  reactStrictMode: true,
  images: { qualities: [75, 90, 92] },
  async headers() {
    return [{
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-XSS-Protection', value: '1; mode=block' },
      ],
    }];
  },
  env: {
    NEXT_PUBLIC_APP_NAME: 'VORNIX',
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  },
};
