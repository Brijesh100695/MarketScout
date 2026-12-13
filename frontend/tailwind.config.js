/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: { navy: "#111B35", canvas: "#F8FAFC" },
      boxShadow: { card: "0 1px 2px rgb(15 23 42 / 0.05)" },
    },
  },
  plugins: [],
};
