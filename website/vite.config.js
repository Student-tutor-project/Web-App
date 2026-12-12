// Pages: landing, messages (chat), chat reports for the team, the community centres page, their dashboard, the student volunteer page and profile, the team desk, and safety/privacy/terms.
// inspect.html stays dev-only.
import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        admin: resolve(import.meta.dirname, "admin.html"),
        safety: resolve(import.meta.dirname, "safety.html"),
        guidelines: resolve(import.meta.dirname, "guidelines.html"),
        centres: resolve(import.meta.dirname, "centres.html"),
        centre: resolve(import.meta.dirname, "centre.html"),
        volunteer: resolve(import.meta.dirname, "volunteer.html"),
        profile: resolve(import.meta.dirname, "profile.html"),
        messages: resolve(import.meta.dirname, "messages.html"),
        reports: resolve(import.meta.dirname, "reports.html"),
      },
    },
  },
});
