import type { Config } from 'tailwindcss';

const color = (name: string) => 'var(--vornix-' + name + ')';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        vornix: {
          bg: color('bg'),
          'bg-secondary': color('bg-secondary'),
          'bg-tertiary': color('bg-tertiary'),
          background: color('bg'),
          'background-secondary': color('bg-secondary'),
          'secondary-bg': color('bg-secondary'),
          surface: color('surface'),
          'surface-elevated': color('surface-elevated'),
          'surface-foreground': color('text-primary'),
          panel: color('panel'),
          'panel-light': color('surface'),
          ink: color('ink'),
          foreground: color('text-primary'),
          'text-primary': color('text-primary'),
          'text-secondary': color('text-secondary'),
          'text-tertiary': color('text-tertiary'),
          'text-muted': color('text-muted'),
          border: color('border'),
          'border-strong': color('border-strong'),
          accent: { DEFAULT: 'rgb(var(--vornix-brass) / <alpha-value>)', hover: color('accent-hover'), active: color('accent-dim'), foreground: color('ink') },
          'secondary-accent': color('warning'),
          'tertiary-accent': color('info'),
          success: color('success'),
          warning: color('warning'),
          error: color('error'),
          info: color('info'),
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        display: ['var(--font-heading)', 'var(--font-sans)', 'sans-serif'],
        mono: ['var(--font-mono)', 'monospace'],
      },
      boxShadow: { panel: '0 8px 30px rgba(0,0,0,.2)' },
      spacing: { '18': '4.5rem', '88': '22rem' },
    },
  },
  plugins: [],
};

export default config;
