/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F4F2EC',
        surface: '#FFFFFF',
        soft: '#FAF9F5',
        ink: '#10131A',
        inksoft: '#343B49',
        muted: '#667085',
        faint: '#98A2B3',
        border: '#E6E2D8',
        borderstrong: '#D6D1C4',
        accent: '#C2410C',
        accentsoft: '#FDE8DB',
        success: '#067647',
        successsoft: '#DCF2E6',
        danger: '#B42318',
        dangersoft: '#FBE4E1',
        warning: '#8A5A00',
        warningsoft: '#FFF0C8',
      },
      boxShadow: {
        card: '0 6px 14px rgba(16,19,26,0.06)',
        float: '0 8px 20px rgba(16,19,26,0.14)',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'Segoe UI', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
