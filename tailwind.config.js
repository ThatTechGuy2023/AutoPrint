/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "media",
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#3b82f6",
          dark: "#2563eb",
          light: "#eff6ff",
        },
        ink: "var(--ink)",
        muted: "var(--muted)",
        surface: "var(--surface-strong)",
        border: "var(--border-subtle)",
        bg: "var(--bg)",
        success: "#16A34A",
        danger: "#DC2626",
      },
      boxShadow: {
        card: "0 10px 30px rgba(15, 23, 42, 0.06)",
        soft: "0 1px 3px rgba(15, 23, 42, 0.08)",
        glass: "0 8px 32px rgba(15,23,42,0.10), 0 1px 0 rgba(255,255,255,0.5) inset",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: {
        "3xl": "1.5rem",
      },
    },
  },
  plugins: [],
};
