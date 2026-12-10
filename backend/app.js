// Builds the Express app: security headers, API routes and frontend website.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import compression from "compression";
import cors from "cors";
import express from "express";
import helmet from "helmet";

import { env } from "./config/env.js";
import { health } from "./controllers/storeController.js";
import { serveMedia } from "./controllers/mediaController.js";
import { razorpayWebhook } from "./controllers/orderController.js";
import { shiprocketWebhook, shipwayWebhook } from "./controllers/shippingController.js";
import { errorHandler, notFoundHandler } from "./middleware/errorMiddleware.js";
import { apiLimiter } from "./middleware/rateLimiters.js";
import adminRoutes from "./routes/adminRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import storeRoutes from "./routes/storeRoutes.js";
import { isAllowedOrigin } from "./utils/origins.js";
import { renderIndex, renderRobots, renderSitemap } from "./services/seo.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.resolve(__dirname, "..", "frontend", "dist");
const FRONTEND_ASSETS = path.join(FRONTEND_DIST, "assets");

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", env.trustProxy);

  // ---------- SECURITY ----------
  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: "cross-origin",
      },
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "script-src": [
            "'self'",
            "https://connect.facebook.net",
            "https://www.googletagmanager.com",
          ],
          "style-src": [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
          ],
          "font-src": ["'self'", "data:", "https://fonts.gstatic.com"],
          "img-src": ["'self'", "data:", "blob:", "https:"],
          "connect-src": [
            "'self'",
            "https://api.cloudinary.com",
            "https://www.facebook.com",
            "https://connect.facebook.net",
            "https://www.googletagmanager.com",
            "https://www.google-analytics.com",
            "https://*.google-analytics.com",
            "https://*.analytics.google.com",
          ],
          "media-src": ["'self'", "blob:", "https://res.cloudinary.com"],
          "object-src": ["'none'"],
          "frame-ancestors": ["'self'"],
          "frame-src": ["'self'", "https://www.facebook.com"],
          "form-action": ["'self'", "https://www.facebook.com"],
          "upgrade-insecure-requests": null,
        },
      },
    }),
  );

  app.use(compression());

  // ---------- CORS ----------
  app.use(
    "/api",
    cors((req, callback) => {
      callback(null, {
        origin: isAllowedOrigin(req.get("origin"), req),
        methods: ["GET", "POST", "PATCH", "DELETE"],
        allowedHeaders: ["Content-Type", "Authorization"],
        maxAge: 600,
      });
    }),
  );

  // ---------- RAZORPAY WEBHOOK ----------
  app.post(
    "/api/payments/razorpay/webhook",
    express.raw({
      type: "*/*",
      limit: "1mb",
    }),
    razorpayWebhook,
  );

  app.use(
    express.json({
      limit: "200kb",
    }),
  );

  // ---------- API ROUTES ----------
  app.get("/api/health", health);
  app.get("/api/media/:id", serveMedia);

  app.post(
    "/api/delivery/updates",
    express.urlencoded({
      extended: true,
      limit: "1mb",
    }),
    shipwayWebhook,
  );
  app.post("/api/delivery/courier-updates", shiprocketWebhook);

  app.use("/api", apiLimiter);
  app.use("/api/store", storeRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/orders", orderRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api", contactRoutes);
  app.use("/api", notFoundHandler);

  // ---------- SEO ROUTES ----------
  app.get("/robots.txt", (req, res) => {
    res
      .type("text/plain")
      .set("Cache-Control", "public, max-age=3600")
      .send(renderRobots(req));
  });

  app.get("/sitemap.xml", async (req, res) => {
    res
      .type("application/xml")
      .set("Cache-Control", "public, max-age=3600")
      .send(await renderSitemap(req));
  });


    // ---------- PRODUCT VIDEOS ----------
  // Videos are uploaded to a "videos" folder on the server (Hostinger File Manager),
  // outside the app so redeploys don't delete them. VIDEOS_DIR can point to it directly.
  const VIDEOS_DIR = [
    process.env.VIDEOS_DIR,
    path.resolve(__dirname, "..", "videos"),
    path.resolve(__dirname, "..", "..", "videos"),
    path.resolve(__dirname, "..", "..", "..", "videos"),
    path.resolve(__dirname, "..", "..", "..", "..", "videos"),
  ].find((dir) => dir && fs.existsSync(dir));

  if (VIDEOS_DIR) {
    console.log("Videos folder:", VIDEOS_DIR);
    app.use("/videos", express.static(VIDEOS_DIR, { index: false, maxAge: "30d" }));
  } else {
    console.warn("Videos folder not found - product videos will not play.");
  }

  // ---------- FRONTEND ----------
  if (fs.existsSync(path.join(FRONTEND_DIST, "index.html"))) {
    console.log("Frontend build found:", FRONTEND_DIST);

    // Serve Vite assets.
    app.use(
      "/assets",
      express.static(FRONTEND_ASSETS, {
        immutable: true,
        maxAge: "365d",
        fallthrough: false,
      }),
    );

    // Serve other static frontend files.
    app.use(
      express.static(FRONTEND_DIST, {
        index: false,
        maxAge: env.isProd ? "1d" : 0,
      }),
    );

    // React application fallback.
    // Read index.html on every request to avoid stale asset filenames.
    app.get(/^(?!\/api(\/|$)).*/, async (req, res, next) => {
      try {
        const indexPath = path.join(FRONTEND_DIST, "index.html");

        if (!fs.existsSync(indexPath)) {
          return res.status(503).send("Frontend build is unavailable.");
        }

        const indexHtml = fs.readFileSync(indexPath, "utf8");

        res.set("Cache-Control", "no-cache, no-store, must-revalidate");
        res.set("Pragma", "no-cache");
        res.set("Expires", "0");

        const html = await renderIndex(indexHtml, req);

        res.type("html").send(html);
      } catch (error) {
        next(error);
      }
    });
  } else {
    console.warn("Frontend dist folder not found:", FRONTEND_DIST);

    app.get("/", (req, res) => {
      res.json({
        name: `${env.store.name} API`,
        status: "ok",
        health: "/api/health",
      });
    });
  }

  // ---------- ERROR HANDLING ----------
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
