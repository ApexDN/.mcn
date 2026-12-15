/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F7F7F3',
        'surface-card': '#FFFFFF',
        ink: '#111111',
        'ink-muted': '#4B4B4B',
        'on-ink': '#F7F7F3',
        lime: '#B8F22E',
        'on-lime': '#111111',
        violet: '#7C4DFF',
        'on-violet': '#FFFFFF',
        pink: '#FF78AC',
        'on-pink': '#111111',
        'grid-line': '#E2E2DC',
        success: '#0E9F6E',
        error: '#E02424',
      },
      fontFamily: {
        display: ['"Archivo Black"', 'sans-serif'],
        body: ['"Space Grotesk"', 'sans-serif'],
        code: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        'brutal-sm': '2px 2px 0px #111111',
        brutal: '4px 4px 0px #111111',
        'brutal-lg': '6px 6px 0px #111111',
      },
    },
  },
  plugins: [],
};
