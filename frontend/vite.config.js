export default { esbuild: { jsx: "automatic" }, server: { proxy: { "/api": "http://127.0.0.1:8888", "/video_feed": "http://127.0.0.1:8888" } } };
