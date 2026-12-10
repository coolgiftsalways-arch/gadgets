// Link product videos from S:\gadgets\videos to products.
//   rename  -> renames files that still have their Cloudinary code to "<Product> 1.mp4"
//   preview -> shows which product each video goes to (changes nothing)
//   apply   -> copies videos to S:\gadgets\videos-upload with web-safe names and saves the links
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import Product from "../models/Product.js";

const mode = process.argv[2] || "preview";
const SRC = "S:/gadgets/videos";
const OUT = "S:/gadgets/videos-upload";
const BASE = "https://coolgadgetshub.in/videos";
const EXT = new Set([".mp4", ".webm", ".mov"]);
const MAX_VIDEOS = 4;

const clean = (s) => String(s).replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").trim();
const key = (s) => clean(s).toLowerCase();
const slug = (s) => key(s).normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const listFiles = () =>
  fs.readdirSync(SRC).filter((f) => EXT.has(path.extname(f).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
const isCloudinary = (u) => String(u).includes("res.cloudinary.com");

await mongoose.connect(env.mongoUri);
const products = await Product.find({}, "name videos");
const byName = new Map(products.map((p) => [key(p.name), p]));

if (mode === "rename") {
  const backup = JSON.parse(fs.readFileSync("S:/gadgets/cloudinary-backup.json", "utf8"));
  const byCode = new Map();
  for (const p of backup) {
    (p.videos || []).forEach((v, i) => {
      byCode.set(path.parse(new URL(v).pathname).name.toLowerCase(), `${clean(p.name)} ${i + 1}`);
    });
  }
  for (const f of listFiles()) {
    const target = byCode.get(f.split(".")[0].toLowerCase());
    if (!target) continue;
    const to = target + path.extname(f).toLowerCase();
    fs.renameSync(path.join(SRC, f), path.join(SRC, to));
    console.log(`RENAMED  ${f}  ->  ${to}`);
  }
  console.log("");
}

// Work out which product each file belongs to: "<Product name>.mp4" or "<Product name> 2.mp4"
const plan = new Map();
const unmatched = [];
for (const f of listFiles()) {
  const base = path.parse(f).name;
  const withoutNumber = base.replace(/\s+\d+$/, "");
  const product = byName.get(key(base)) || byName.get(key(withoutNumber));
  if (!product) { unmatched.push(f); continue; }
  if (!plan.has(product.id)) plan.set(product.id, { product, files: [] });
  plan.get(product.id).files.push(f);
}

console.log("=== MATCHED ===");
for (const { product, files } of plan.values()) console.log(`OK  ${product.name}  <-  ${files.join(" | ")}`);

console.log("\n=== FILES WITH NO PRODUCT (rename these to a product name below) ===");
for (const f of unmatched) console.log(`??  ${f}`);

console.log("\n=== PRODUCT NAMES (copy exactly; add  2, 3 for extra videos) ===");
for (const p of products) {
  const had = (p.videos || []).length ? `  [had ${p.videos.length} video(s)]` : "";
  console.log(`    ${clean(p.name)}${plan.has(p.id) ? "  ✓" : had}`);
}

if (mode === "apply") {
  fs.mkdirSync(OUT, { recursive: true });
  console.log("\n=== SAVING ===");
  for (const p of products) {
    const entry = plan.get(p.id);
    let videos = (p.videos || []).filter((v) => !isCloudinary(v) && !v.startsWith(BASE));
    if (entry) {
      entry.files.slice(0, MAX_VIDEOS).forEach((f, i) => {
        const name = `${slug(p.name)}-${i + 1}${path.extname(f).toLowerCase()}`;
        fs.copyFileSync(path.join(SRC, f), path.join(OUT, name));
        videos.push(`${BASE}/${name}`);
      });
    }
    await Product.updateOne({ _id: p._id }, { $set: { videos } });
    if (entry) console.log(`SAVED  ${p.name}: ${videos.length} video(s)`);
  }
  console.log(`\nNow upload everything in ${OUT} to Hostinger: public_html/videos/`);
} else {
  console.log("\nPreview only. Nothing was saved.");
}
await mongoose.disconnect();
