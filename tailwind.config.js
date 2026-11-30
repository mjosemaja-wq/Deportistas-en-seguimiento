/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        verde: { DEFAULT: '#0B6E4F', 50: '#E7F3EE', 100: '#CFE8DD', 700: '#08573E', 800: '#06412F' },
        azul: { DEFAULT: '#13315C', 50: '#E8EDF5', 100: '#C9D5E8', 700: '#0E2546', 800: '#0A1B33' },
        ambar: { DEFAULT: '#F2A541', 50: '#FEF5E8', 100: '#FCE6C4', 700: '#B9741B' },
        niebla: '#E4EDF2',
        tinta: '#1C2B36',
        rojo: { DEFAULT: '#C0392B', 50: '#FBEBE9', 700: '#962D21' },
      },
      fontFamily: {
        titulo: ['Montserrat', 'system-ui', 'sans-serif'],
        sans: ['"Work Sans"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
