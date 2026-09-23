/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        display: ['Space Grotesk', 'sans-serif'],
      },
      colors: {
        ks: {
          bg: '#fafcffff',
          surface: '#e0e3f5ff',
          border: '#666a7eff',
          accent: '#C9A227',
          'accent-hover': '#B59120',
          text: '#EDEDE7',
          muted: '#9B9FA8',
        },
      },
    },
  },
  plugins: [],
};
