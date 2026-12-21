import designer from "../../index.js";
export default {
  plugins: [designer()],
  esbuild: { jsxFactory: "h" },
  server: { host: "127.0.0.1" },
};
