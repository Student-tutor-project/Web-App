// Pages: landing, booking, messages (chat), the guardian's chat view, chat reports for the team, the community centres page, their dashboard and the student volunteer page, the team's tutor checks, the guardian's consent link, and safety/privacy/terms.
// inspect.html stays dev-only.
import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({
  build: {
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        money: resolve(import.meta.dirname, "money.html"),
        book: resolve(import.meta.dirname, "book.html"),
        admin: resolve(import.meta.dirname, "admin.html"),
        consent: resolve(import.meta.dirname, "consent.html"),
        safety: resolve(import.meta.dirname, "safety.html"),
        guidelines: resolve(import.meta.dirname, "guidelines.html"),
        centres: resolve(import.meta.dirname, "centres.html"),
        centre: resolve(import.meta.dirname, "centre.html"),
        volunteer: resolve(import.meta.dirname, "volunteer.html"),
        profile: resolve(import.meta.dirname, "profile.html"),
        messages: resolve(import.meta.dirname, "messages.html"),
        guardian: resolve(import.meta.dirname, "guardian.html"),
        reports: resolve(import.meta.dirname, "reports.html"),
      },
    },
  },
});
