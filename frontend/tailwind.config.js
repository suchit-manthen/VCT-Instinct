/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#07090b",
          900: "#0c0f12",
          850: "#111519",
          800: "#161b20",
          700: "#1e242b",
          600: "#283038",
        },
        line: "#2a3139",
        chalk: "#f4f6f8",
        mute: "#9aa4ae",
        clutch: {
          DEFAULT: "#2ee59d",
          dark: "#0d2b21",
          bright: "#5cf0b6",
        },
        choke: {
          DEFAULT: "#f44358",
          dark: "#2c0e14",
          bright: "#ff6b7d",
        },
        signal: "#f5c542",
      },
      fontFamily: {
        display: ["Anton", "Impact", "Haettenschweiler", "sans-serif"],
        sans: ["Manrope", "Inter", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "Consolas", "monospace"],
      },
      letterSpacing: {
        wider2: "0.1em",
        wider3: "0.14em",
      },
      transitionTimingFunction: {
        smooth: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(0, 0, 0, 0.35), 0 8px 24px -14px rgba(0, 0, 0, 0.6)",
        card: "0 12px 36px -18px rgba(0, 0, 0, 0.75)",
        lift: "0 20px 50px -20px rgba(0, 0, 0, 0.7)",
      },
      keyframes: {
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        countdown: {
          "0%": { transform: "scale(1.2)", opacity: "0" },
          "20%": { transform: "scale(1)", opacity: "1" },
          "82%": { transform: "scale(1)", opacity: "1" },
          "100%": { transform: "scale(0.92)", opacity: "0" },
        },
        scorePop: {
          "0%": { transform: "scale(0.88)", opacity: "0.4" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
      },
      animation: {
        "fade-up": "fadeUp 0.3s cubic-bezier(0.22, 1, 0.36, 1) both",
        countdown: "countdown 0.95s ease-out both",
        "score-pop": "scorePop 0.3s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [],
};
