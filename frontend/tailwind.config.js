/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0B131B",
          900: "#0F1923",
          850: "#152230",
          800: "#1C2C3D",
          700: "#243648",
          600: "#31465C",
        },
        line: "#2A3B4C",
        chalk: "#ECE8E1",
        mute: "#9BA8B5",
        brand: {
          DEFAULT: "#FF4655",
          solid: "#D93644",
          bright: "#FF6370",
        },
        clutch: {
          DEFAULT: "#10D9A0",
          dark: "#09261E",
          bright: "#3CE8B8",
        },
        choke: {
          DEFAULT: "#FF4655",
          dark: "#2F1219",
          bright: "#FF6B77",
        },
        signal: "#F2C94C",
      },
      fontFamily: {
        display: ["Anton", "Impact", "Haettenschweiler", "sans-serif"],
        sans: ["Manrope", "Inter", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "Consolas", "monospace"],
      },
      letterSpacing: {
        wider2: "0.08em",
        wider3: "0.12em",
      },
      transitionTimingFunction: {
        smooth: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(4, 9, 14, 0.45), 0 8px 24px -14px rgba(4, 9, 14, 0.7)",
        card: "0 14px 40px -18px rgba(4, 9, 14, 0.85)",
        lift: "0 22px 54px -20px rgba(4, 9, 14, 0.85)",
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
        "fade-up": "fadeUp 0.28s cubic-bezier(0.22, 1, 0.36, 1) both",
        countdown: "countdown 0.95s ease-out both",
        "score-pop": "scorePop 0.28s cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [],
};
