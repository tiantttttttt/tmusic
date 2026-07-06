/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts}'],
  theme: {
    extend: {
      colors: {
        accent: {
          50: '#eff6ff',
          100: '#dbeafe',
          200: '#bfdbfe',
          300: '#93c5fd',
          400: '#60a5fa',
          500: '#3b82f6',
          600: '#2563eb',
          700: '#1d4ed8',
        },
        ink: {
          DEFAULT: '#1e293b',
          soft: '#475569',
          muted: '#94a3b8',
        },
      },
      boxShadow: {
        soft: '0 12px 40px -12px rgba(59, 130, 246, 0.22)',
        dock: '0 -1px 0 rgba(15, 23, 42, 0.06)',
      },
    },
  },
  plugins: [],
};
