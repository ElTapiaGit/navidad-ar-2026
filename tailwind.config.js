/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
      },
      colors: {
        pine: {
          50: '#f1f7f3',
          100: '#dcebe1',
          600: '#1f6a47',
          700: '#185438',
          800: '#14432e',
          900: '#103626',
        },
        crimson: {
          50: '#fef2f2',
          100: '#fee2e2',
          600: '#c82333',
          700: '#a61b29',
        },
        gold: {
          100: '#fef3c7',
          400: '#e2a93b',
          500: '#c88d1d',
          600: '#a47012',
        },
      },
    },
  },
  plugins: [],
}
