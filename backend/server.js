// Starts the GADGETÉ store backend.
// Compatible with Node.js ES modules and hosting environments.

import mongoose from "mongoose";
import { env, checkEnv } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { startPaymentSweep } from "./services/paymentSweep.js";
import { startTrackingSweep } from "./services/trackingSweep.js";
import { backgroundIdle } from "./services/background.js";
import { seedIfEmpty } from "./seed/seedProducts.js";
import { loadStoreSettings, startSettingsRefresh } from "./services/storeSettings.js";

// Support normal ports and socket paths provided by hosting platforms.
const rawPort = String(process.env.PORT || "");
const listenOn = rawPort && !/^\d+$/.test(rawPort) ? rawPort : env.port;

let server;
let stopPaymentSweep;
let stopTrackingSweep;
let isShuttingDown = false;

async function main() {
  // Validate environment variables.
  const { errors, warnings } = checkEnv();

  warnings.forEach((warning) => {
    console.warn("⚠", warning);
  });

  if (errors.length > 0) {
    errors.forEach((error) => {
      console.error("✖", error);
    });

    process.exit(1);
  }

  // Connect MongoDB.
  try {
    await connectDB(env.mongoUri);
    console.log("✓ MongoDB connected successfully");
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);

    if (error.hint) {
      console.error("→", error.hint);
    }

    process.exit(1);
  }

  // Settings saved in Admin → Settings (offer, delivery days, discounts…) override .env.
  try {
    await loadStoreSettings();
    startSettingsRefresh();
    console.log("✓ Store settings loaded");
  } catch (error) {
    console.warn("Store settings could not be loaded — using .env values:", error.message);
  }

  // Seed products if the database is empty.
  try {
    await seedIfEmpty();
    console.log("✓ Product seeding completed");
  } catch (error) {
    console.error("Product seeding failed:", error);
    process.exit(1);
  }

  // Start Express application.
  const app = createApp();

  server = app.listen(listenOn, () => {
    console.log("-----------------------------------");
    console.log("       GADGETÉ BACKEND STARTED");
    console.log("-----------------------------------");
    console.log(`Server running on: ${listenOn}`);
    console.log(`Environment: ${env.nodeEnv || "development"}`);
    console.log("-----------------------------------");
  });

  // Start background services.
  stopPaymentSweep = startPaymentSweep();
  stopTrackingSweep = startTrackingSweep();

  console.log("✓ Payment sweep started");
  console.log("✓ Tracking sweep started");
}

// Graceful shutdown.
async function shutdown(signal) {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(`\n${signal} received. Shutting down backend...`);

  try {
    if (typeof stopPaymentSweep === "function") {
      stopPaymentSweep();
    }

    if (typeof stopTrackingSweep === "function") {
      stopTrackingSweep();
    }

    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
      });
    }

    await backgroundIdle();

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }

    console.log("✓ Backend stopped successfully");
    process.exit(0);
  } catch (error) {
    console.error("Error during shutdown:", error);
    process.exit(1);
  }
}

// Handle shutdown signals.
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

// Handle startup errors.
main().catch((error) => {
  console.error("Server failed to start:", error);
  process.exit(1);
});
