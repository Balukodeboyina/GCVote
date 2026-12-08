/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#F1EDFF',
          100: '#E5DFFF',
          200: '#CEC2FF',
          300: '#A999FF',
          400: '#7B69FA',
          500: '#5746F5',
          600: '#4838DB',
          700: '#3B2CB8',
          800: '#312694',
          900: '#2A2278',
          950: '#1B164F',
        },
        aurora: {
          lavender: '#F1EDFF',
          blue: '#EAF3FF',
          mint: '#E8F6F0',
          peach: '#FFF1E5',
          champagne: '#FFF7DC',
          white: '#FFFFFF',
          canvas: '#FAFAFD',
          indigo: '#5746F5',
          text: '#34334B',
          muted: '#6E6D85',
          border: '#E6E6F0',
        },
        pulse: {
          violet: '#5746F5',
          teal: '#1F9D76',
          coral: '#D94E67',
          amber: '#C98A1C',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 4px 20px -2px rgba(52, 51, 75, 0.06), 0 1px 3px rgba(52, 51, 75, 0.04)',
      },
    },
  },
  plugins: [],
}
