import { defineConfig } from "vite";

export default defineConfig({
    base: "./",
    build: {
        target: "es2023",
        rolldownOptions: {
            input: ["index.html", "routes.html", "route-panel.html"]
        }
    }
});
