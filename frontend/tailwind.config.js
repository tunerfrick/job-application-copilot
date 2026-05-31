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
        paper: "#f7f5ef",
      },
      boxShadow: {
        soft: "0 14px 35px rgba(23, 32, 27, 0.1)",
      },
    },
  },
  plugins: [],
};
