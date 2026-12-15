// One-time helper: saves sizes on a product directly in MongoDB.
//
// Put this file in:  D:\gadgets\backend\scripts\addSizes.js
// Run it from the backend folder:
//   cd D:\gadgets\backend
//   node scripts/addSizes.js
//
// Change PRODUCT_NAME / SIZES / SOLD_OUT below to update another product.

import "dotenv/config";
import mongoose from "mongoose";
import Product from "../models/Product.js";

const PRODUCT_NAME = "Red Eye Black Slides"; // part of the product name is enough
const SIZES = ["IND 6", "IND 7", "IND 8", "IND 9", "IND 10"];
const SOLD_OUT = []; // e.g. ["IND 10"]

const uri =
  process.env.MONGODB_URI ||
  process.env.MONGO_URI ||
  process.env.MONGO_URL ||
  process.env.DATABASE_URL ||
  process.env.DB_URI;

if (!uri) {
  console.error(
    "No MongoDB address found in .env. Open D:\\gadgets\\backend\\.env, find the line with mongodb+srv://… and tell me its name.",
  );
  process.exit(1);
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

try {
  await mongoose.connect(uri);

  const matches = await Product.find({
    name: new RegExp(escape(PRODUCT_NAME), "i"),
  });

  if (matches.length === 0) {
    console.error(`No product found with "${PRODUCT_NAME}" in its name.`);
  } else {
    for (const product of matches) {
      product.sizes = SIZES;
      product.soldOutSizes = SOLD_OUT.filter((size) => SIZES.includes(size));
      await product.save();
      console.log(
        `✓ Saved sizes on "${product.name}" (/${product.slug}): ${SIZES.join(", ")}`,
      );
    }
  }
} catch (error) {
  console.error("Could not save the sizes:", error.message);
} finally {
  await mongoose.disconnect();
}
