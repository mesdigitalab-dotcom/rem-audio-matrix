export default { esbuild: { jsx: "automatic" }, server: { proxy: { "/api": "http://localhost:8888", "/video_feed": "http://localhost:8888" } } };
