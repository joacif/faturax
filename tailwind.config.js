/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class', // Habilita o dark mode por classe, mas definiremos por padrão no body
  theme: {
    extend: {
      colors: {
        background: '#101011', // Fundo escuro profundo
        card: '#19191b',       // Grafite/Cinza escuro para cards
        border: '#303033',     // Borda fina elegante
        accent: {
          DEFAULT: '#e6c892',  // Champagne
          hover: '#f0d7aa',
        },
        success: '#10b981',    // Esmeralda para "Pago" / Entradas
        danger: '#ef4444',     // Vermelho para saídas/atrasos
        textMuted: '#b2b1b6',  // Cinza médio para textos secundários
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      boxShadow: {
        'premium': '0 4px 30px rgba(0, 0, 0, 0.4)',
        'premium-sm': '0 2px 12px rgba(0, 0, 0, 0.3)',
      }
    },
  },
  plugins: [],
}
