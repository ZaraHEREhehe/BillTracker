/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          blue:       '#2E9FD6',
          blueDark:   '#1B6FA8',
          blueDeep:   '#0E4A75',
          gray:       '#8B9299',
          bg:         '#EEF2F6',
          card:       '#FFFFFF',
          shell:      '#F4F7FA',
          border:     '#E4EAEF',
          text:       '#16242F',
          textDim:    '#5C6B78',
          textFaint:  '#94A3AF',
          good:       '#2FA86A',
          warn:       '#D69A1F',
          bad:        '#DE4B45',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
