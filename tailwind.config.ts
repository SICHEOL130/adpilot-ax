import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    borderRadius: {none:"0",sm:"2px",DEFAULT:"4px",md:"5px",lg:"7px",xl:"9px","2xl":"10px","3xl":"12px",full:"999px"},
    extend: {
      colors: {
        slate:{50:"#f7f8f8",100:"#eff2f1",200:"#dee3e2",300:"#c9d0ce",400:"#84908d",500:"#64706d",600:"#495350",700:"#323c39",800:"#222b28",900:"#151c1a",950:"#101614"},
        blue:{50:"#effaf5",100:"#d8f6e9",200:"#b9edd9",300:"#87e6c6",400:"#33be96",500:"#089571",600:"#007d5c",700:"#056247",800:"#084f40",900:"#073a32"},
        brand: {
          50: "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          300: "#93c5fd",
          400: "#60a5fa",
          500: "#2563eb",
          600: "#1d4ed8",
          700: "#1e40af",
          800: "#1e3a8a",
          900: "#0f172a",
        },
        surface: {
          DEFAULT: "#ffffff",
          subtle: "#f8fafc",
          muted: "#f1f5f9",
          border: "#e2e8f0",
        },
      },
      fontFamily: {
        sans: [
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
