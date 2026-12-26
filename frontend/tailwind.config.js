/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    screens: {
      xs: '360px',
      sm: '480px',
      md: '768px',
      lg: '1024px',
      xl: '1200px',
      '2xl': '1440px',
    },
    extend: {
      colors: {
        // Additive Haalkhata UI Design Tokens (Batch A)
        hk: {
          bg: 'rgb(var(--bg-rgb) / <alpha-value>)',
          surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
          surface2: 'rgb(var(--surface2-rgb) / <alpha-value>)',
          primary: 'rgb(var(--primary-rgb) / <alpha-value>)',
          primaryHover: 'rgb(var(--primary-hover-rgb) / <alpha-value>)',
          primaryText: 'rgb(var(--primary-text-rgb) / <alpha-value>)',
          text: 'rgb(var(--text-rgb) / <alpha-value>)',
          muted: 'rgb(var(--muted-rgb) / <alpha-value>)',
          border: 'rgb(var(--border-rgb) / <alpha-value>)',
          success: 'rgb(var(--success-rgb) / <alpha-value>)',
          warning: 'rgb(var(--warning-rgb) / <alpha-value>)',
          danger: 'rgb(var(--danger-rgb) / <alpha-value>)',
        },

        // Preserved Legacy Theme Design Tokens
        background: 'var(--color-background)',
        'background-secondary': 'var(--color-background-secondary)',
        card: 'var(--color-card)',
        elevated: 'var(--color-elevated)',
        input: 'var(--color-input)',
        accent: 'var(--color-accent)',
        'accent-secondary': 'var(--color-accent-secondary)',
        text: 'var(--color-text)',
        'text-secondary': 'var(--color-text-secondary)',
        border: 'var(--color-border)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        danger: 'var(--color-danger)',
        info: 'var(--color-info)',

        brand: {
          cream: 'var(--color-brand-cream)',
          yellow: 'var(--color-brand-yellow)',
          orange: '#CC6F00',
          brown: 'var(--color-brand-brown)',
          heroDark: 'var(--color-hero-dark)',
          sale: 'var(--color-sale)',
          purchase: 'var(--color-purchase)',
          credit: 'var(--color-credit)',
          expiry: 'var(--color-expiry)',
          assistant: 'var(--color-assistant)',
        },
        surface: {
          light: '#FFFDF5',
          dark: '#251C16',
        },
      },
      fontFamily: {
        sans: ['"Hind Siliguri"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        latin: ['"Plus Jakarta Sans"', '"Hind Siliguri"', 'system-ui', 'sans-serif'],
        bangla: ['"Hind Siliguri"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(0, 0, 0, 0.05), 0 1px 2px -1px rgba(0, 0, 0, 0.05)',
        'card-elevated': '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.06)',
        'hk-sm': 'var(--shadow-sm)',
        'hk-md': 'var(--shadow-md)',
        'hk-lg': 'var(--shadow-lg)',
        'hk-glass': 'var(--shadow-glass)',
      },
      borderRadius: {
        'hk-sm': '0.75rem',
        'hk-md': '1rem',
        'hk-lg': '1.35rem',
        'hk-xl': '1.75rem',
      },
    },
  },
  plugins: [],
}
