/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#17201b",
        moss: "#46624f",
        leaf: "#6d8b63",
        coral: "#d46a5c",
        amber: "#d99f45",
        paper: "#f3f1ea",
      },
      fontFamily: {
        display: ["Plus Jakarta Sans", "ui-sans-serif", "system-ui", "sans-serif"],
        body: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 4px 24px rgba(23, 32, 27, 0.08)",
        card: "0 2px 8px rgba(23, 32, 27, 0.06), 0 1px 2px rgba(23, 32, 27, 0.04)",
        glow: "0 0 0 3px rgba(109, 139, 99, 0.2)",
      },
      backgroundImage: {
        "hero-gradient": "linear-gradient(135deg, #17201b 0%, #2e4235 50%, #46624f 100%)",
        "score-gradient": "linear-gradient(135deg, #6d8b63 0%, #46624f 100%)",
      },
    },
  },
  plugins: [],
};
