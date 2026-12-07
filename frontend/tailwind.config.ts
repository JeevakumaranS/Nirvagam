import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        background: 'var(--color-background)',
        sidebar: 'var(--color-sidebar)',
        surface: 'var(--color-surface)',
        'surface-secondary': 'var(--color-surface-secondary)',
        'app-frame': 'var(--color-app-frame)',
        'text-primary': 'var(--color-text-primary)',
        'text-secondary': 'var(--color-text-secondary)',
        'text-tertiary': 'var(--color-text-tertiary)',
        border: 'var(--color-border)',
        accent: 'var(--color-accent)',
        'accent-hover': 'var(--color-accent-hover)',
        'accent-subtle': 'var(--color-accent-subtle)',
        success: 'var(--color-success)',
        danger: 'var(--color-danger)',
        warning: 'var(--color-warning)',
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        heading: ['var(--font-heading)'],
        mono: ['var(--font-mono)'],
      },
      fontSize: {
        xs: ['var(--text-caption)', '1.25rem'],     /* >= 13px even at Small (14px) */
        sm: ['var(--text-label)', '1.3125rem'],     /* 14px - labels, >= 13px */
        base: ['1rem', '1.5rem'],                   /* 16px - body */
        md: ['var(--text-button)', '1.4375rem'],    /* 15px - inputs, cells, buttons */
        lg: ['1.25rem', '1.75rem'],                 /* 20px - section/card titles */
        xl: ['1.5rem', '2rem'],                     /* 24px */
        '2xl': ['1.75rem', '2.25rem'],              /* 28px - page title */
        '3xl': ['1.875rem', '2.375rem'],            /* 30px - grand totals & KPIs */
      },
      letterSpacing: {
        heading: '-0.015em',
        section: '0.04em',
      },
      borderRadius: {
        sm: '0.375rem',
        DEFAULT: '0.5rem',
        md: '0.625rem',
        lg: '0.75rem',
        xl: '1rem',
        full: '9999px',
      },
      boxShadow: {
        subtle: 'var(--shadow-subtle)',
        card: 'var(--shadow-card)',
        modal: 'var(--shadow-modal)',
      },
      transitionTimingFunction: {
        standard: 'var(--ease-standard)',
        spring: 'var(--ease-spring)',
      },
      transitionDuration: {
        fast: 'var(--dur-fast)',
        base: 'var(--dur-base)',
        slow: 'var(--dur-slow)',
      },
    },
  },
  plugins: [],
};

export default config;
