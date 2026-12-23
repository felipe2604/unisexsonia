import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      screens: {
        salon: "960px",
      },
      colors: {
        olive: "oklch(77% 0.10 274 / <alpha-value>)",
        cream: "oklch(17.5% 0.014 268 / <alpha-value>)",
        sand: "oklch(83% 0.095 62 / <alpha-value>)",
        ink: "oklch(96% 0.006 75 / <alpha-value>)",
        muted: "oklch(70% 0.016 262 / <alpha-value>)",
        surface: "oklch(95.5% 0.008 75 / <alpha-value>)",
        "surface-2": "oklch(92% 0.010 75 / <alpha-value>)",
        "paper-2": "oklch(21% 0.016 268 / <alpha-value>)",
        "paper-3": "oklch(25% 0.017 268 / <alpha-value>)",
        rule: "oklch(30% 0.016 266 / <alpha-value>)",
        "accent-ink": "oklch(19% 0.035 274 / <alpha-value>)",
        "accent-deep": "oklch(44% 0.13 274 / <alpha-value>)",
        "well-ink": "oklch(21% 0.016 268 / <alpha-value>)",
        "well-muted": "oklch(47% 0.016 265 / <alpha-value>)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "sans-serif"],
      },
    },
  },
  plugins: [],
} satisfies Config;
