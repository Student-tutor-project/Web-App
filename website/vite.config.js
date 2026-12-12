// Pages: landing, messages (chat), chat reports for the team, the community centres page, their dashboard, the student volunteer page and profile, the team desk, and safety/privacy/terms.
// inspect.html stays dev-only.
import { defineConfig } from "vite";
import { resolve } from "node:path";


// SEO files, built from the live domain. Vercel sets VERCEL_PROJECT_PRODUCTION_URL; set SITE_URL to use your own domain.
// With neither set (local builds) the canonical links and sitemap are skipped.
const host = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
const SITE = host ? (host.startsWith("http") ? host : `https://${host}`).replace(/\/$/, "") : "";
const INDEXED = { "index.html": "/", "volunteer.html": "/volunteer.html", "safety.html": "/safety.html", "guidelines.html": "/guidelines.html" };
const seo = {
  name: "seo",
  transformIndexHtml(html, ctx) {
    const path = INDEXED[(ctx.filename || "").split("/").pop()];
    if (!SITE || !path) return html;
    const tags = `<link rel="canonical" href="${SITE}${path}" />\n  <meta property="og:url" content="${SITE}${path}" />`;
    return html.replace("</head>", `  ${tags}\n</head>`).replace(/(property="og:image" content=")\.\//, `$1${SITE}/`);
  },
  generateBundle() {
    const disallow = ["/admin.html", "/centre.html", "/centres.html", "/messages.html", "/profile.html", "/reports.html"];
    this.emitFile({ type: "asset", fileName: "robots.txt",
      source: `User-agent: *\n${disallow.map((d) => `Disallow: ${d}`).join("\n")}\n${SITE ? `\nSitemap: ${SITE}/sitemap.xml\n` : ""}` });
    if (SITE) this.emitFile({ type: "asset", fileName: "sitemap.xml",
      source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.values(INDEXED).map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join("\n")}\n</urlset>\n` });
  },
};

export default defineConfig({
  plugins: [seo],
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
