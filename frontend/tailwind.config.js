/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          blue:       '#764ba2',
          blueDark:   '#7c3aed',
          blueDeep:   '#667eea',
          gray:       '#6b7280',
          bg:         '#f8f9fa',
          card:       '#ffffff',
          shell:      '#f0f2f6',
          border:     '#e0e0e0',
          text:       '#1a1a2e',
          textDim:    '#6b7280',
          textFaint:  '#9ca3af',
          good:       '#4caf50',
          warn:       '#D69A1F',
          bad:        '#DE4B45',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      keyframes: {
        // Enter: element sweeps IN from an offset to centre, counter to the panel's direction.
        // text-enter-left  = starts at -24px (left of centre), moves right → panel slid LEFT
        // text-enter-right = starts at +24px (right of centre), moves left → panel slid RIGHT
        // Duration matches the panel slide (550ms) so text and panel land together.
        'text-enter-left': {
          from: { opacity: '0', transform: 'translateX(-24px)' },
          to:   { opacity: '1', transform: 'translateX(0)' },
        },
        'text-enter-right': {
          from: { opacity: '0', transform: 'translateX(24px)' },
          to:   { opacity: '1', transform: 'translateX(0)' },
        },
      },
      animation: {
        // fill-mode `both`:
        //   `backwards` — holds the `from` state from t=0, preventing a flash of the
        //                  end state before the animation starts.
        //   `forwards`  — holds the `to` state after the animation completes.
        'text-enter-left':  'text-enter-left  550ms cubic-bezier(0.65,0,0.35,1) both',
        'text-enter-right': 'text-enter-right 550ms cubic-bezier(0.65,0,0.35,1) both',
      },
    },
  },
  plugins: [],
};
