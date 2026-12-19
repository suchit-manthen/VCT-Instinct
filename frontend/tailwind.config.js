/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#060708",
          900: "#080a0b",
          850: "#0b0d0f",
          800: "#101317",
          700: "#171b1f",
          600: "#22272c",
        },
        line: "#2a2f34",
        chalk: "#f3f5f0",
        mute: "#8c959b",
        clutch: {
          DEFAULT: "#37f3a1",
          dark: "#0d2b21",
          bright: "#78ffc4",
        },
        choke: {
          DEFAULT: "#ff4057",
          dark: "#2c0e14",
          bright: "#ff7b89",
        },
        signal: "#ffd84d",
      },
      fontFamily: {
        display: ["Anton", "Impact", "Haettenschweiler", "sans-serif"],
        sans: ["Manrope", "Inter", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "Consolas", "monospace"],
      },
      letterSpacing: {
        wider2: "0.18em",
        wider3: "0.28em",
      },
      borderRadius: {
        "4xl": "2rem",
      },
      transitionTimingFunction: {
        smooth: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(0, 0, 0, 0.25), 0 10px 30px -12px rgba(0, 0, 0, 0.55)",
        card: "inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 24px 70px -24px rgba(0, 0, 0, 0.75)",
        glow: "0 0 60px rgba(55, 243, 161, 0.12)",
        "glow-green": "0 10px 30px -8px rgba(55, 243, 161, 0.45)",
        "glow-red": "0 10px 30px -8px rgba(255, 64, 87, 0.45)",
        lift: "0 24px 80px rgba(0, 0, 0, 0.55)",
      },
      keyframes: {
        marquee: {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        pulseRing: {
          "0%": { transform: "scale(0.85)", opacity: "0.7" },
          "80%, 100%": { transform: "scale(1.5)", opacity: "0" },
        },
        flicker: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.75" },
        },
        scan: {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100%)" },
        },
        countdown: {
          "0%": { transform: "scale(1.45)", opacity: "0" },
          "18%": { transform: "scale(1)", opacity: "1" },
          "78%": { transform: "scale(1)", opacity: "1" },
          "100%": { transform: "scale(0.82)", opacity: "0" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        scorePop: {
          "0%": { transform: "scale(0.7)", opacity: "0" },
          "50%": { transform: "scale(1.08)" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
      },
      animation: {
        marquee: "marquee 28s linear infinite",
        "fade-up": "fadeUp 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both",
        "pulse-ring": "pulseRing 2.4s ease-out infinite",
        flicker: "flicker 3s ease-in-out infinite",
        scan: "scan 5s linear infinite",
        countdown: "countdown 1s ease-in-out both",
        shimmer: "shimmer 2s linear infinite",
        "score-pop": "scorePop 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) both",
      },
    },
  },
  plugins: [],
};
