/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Pretendard Variable', 'Pretendard', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
      },
      colors: {
        line: '#EEF0F3',
        brand: { 50: '#EDFAF3', 300: '#7DDDAA', 400: '#3FCB86', 500: '#22C070', 600: '#17A45C' },
      },
    },
  },
  plugins: [],
}
