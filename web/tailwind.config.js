/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F2F6FB',
        surface: '#FFFFFF',
        soft: '#F7FAFD',
        ink: '#0F315D',
        inksoft: '#2C4E76',
        muted: '#5E7897',
        faint: '#93A9C2',
        border: '#D9E6F2',
        borderstrong: '#BAD2E7',
        accent: '#ED1B24',
        accentsoft: '#FDE9EA',
        brand: '#ED1B24',
        navy: '#0F315D',
        navysoft: '#E8F0FA',
        sky: '#00ADF1',
        skysoft: '#E3F6FE',
        steel: '#9AC9E4',
        success: '#067647',
        successsoft: '#DCF2E6',
        danger: '#B42318',
        dangersoft: '#FBE4E1',
        warning: '#8A5A00',
        warningsoft: '#FFF0C8',
      },
      boxShadow: {
        card: '0 6px 14px rgba(21,28,42,0.06)',
        float: '0 8px 20px rgba(21,28,42,0.14)',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'Segoe UI', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
