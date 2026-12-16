/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        white: v('white'),
        slate: {
          50: v('slate-50'),
          100: v('slate-100'),
          200: v('slate-200'),
          300: v('slate-300'),
          400: v('slate-400'),
          500: v('slate-500'),
          600: v('slate-600'),
          700: v('slate-700'),
          800: v('slate-800'),
          900: v('slate-900'),
        },
        brand: {
          50: v('brand-50'),
          100: v('brand-100'),
          200: v('brand-200'),
          300: v('brand-300'),
          400: v('brand-400'),
          500: v('brand-500'),
          600: v('brand-600'),
          700: v('brand-700'),
          800: v('brand-800'),
          900: v('brand-900'),
        },
        ink: {
          900: v('ink-900'),
          700: v('ink-700'),
          500: v('ink-500'),
          300: v('ink-300'),
          100: v('ink-100'),
        },
        emerald: {
          50: v('emerald-50'),
          100: v('emerald-100'),
          200: v('emerald-200'),
          400: v('emerald-400'),
          500: v('emerald-500'),
          600: v('emerald-600'),
          700: v('emerald-700'),
          800: v('emerald-800'),
        },
        amber: {
          50: v('amber-50'),
          100: v('amber-100'),
          200: v('amber-200'),
          400: v('amber-400'),
          500: v('amber-500'),
          600: v('amber-600'),
          700: v('amber-700'),
          800: v('amber-800'),
          900: v('amber-900'),
        },
        rose: {
          50: v('rose-50'),
          100: v('rose-100'),
          400: v('rose-400'),
          500: v('rose-500'),
          600: v('rose-600'),
          700: v('rose-700'),
        },
        sky: {
          50: v('sky-50'),
          100: v('sky-100'),
          600: v('sky-600'),
          700: v('sky-700'),
          800: v('sky-800'),
        },
        violet: {
          50: v('violet-50'),
          100: v('violet-100'),
          500: v('violet-500'),
          700: v('violet-700'),
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        lg: '0.5rem',
        xl: '10px',
        '2xl': '14px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(10,18,30,0.06), 0 10px 28px -14px rgba(10,18,30,0.22)',
      },
    },
  },
  plugins: [],
}
