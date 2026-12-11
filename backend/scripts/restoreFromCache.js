// Put photos recovered from Chrome's cache back into the products (stored in MongoDB).
// Preview: node --env-file=.env scripts/restoreFromCache.js S:\gadgets\recovered
// Save:    node --env-file=.env scripts/restoreFromCache.js S:\gadgets\recovered --apply
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import Media from "../models/Media.js";
import Product from "../models/Product.js";

const [source, flag] = process.argv.slice(2);
const apply = flag === "--apply";

function imageType(b) {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.toString("hex", 0, 8) === "89504e470d0a1a0a") return "image/png";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (b.toString("ascii", 4, 12) === "ftypavif") return "image/avif";
  return null;
}

// Biggest file per Cloudinary code = best quality copy
const files = new Map();
for (const name of fs.readdirSync(source)) {
  const id = name.split(".")[0].replace(/\s*\(\d+\)$/, "").toLowerCase();
  const full = path.join(source, name);
  const size = fs.statSync(full).size;
  if (!files.has(id) || files.get(id).size < size) files.set(id, { full, size });
}

await mongoose.connect(env.mongoUri);
console.log(apply ? "SAVING CHANGES\n" : "PREVIEW ONLY (add --apply to save)\n");

let fixed = 0, missing = 0;
for (const product of await Product.find({}, "name images")) {
  if (!product.images.some((u) => u.includes("res.cloudinary.com"))) continue;
  const images = [];
  const lost = [];
  for (const url of product.images) {
    if (!url.includes("res.cloudinary.com")) { images.push(url); continue; }
    const id = path.parse(new URL(url).pathname).name.toLowerCase();
    const file = files.get(id);
    const buffer = file && fs.readFileSync(file.full);
    const contentType = buffer && imageType(buffer);
    if (!contentType) { lost.push(id); missing++; continue; }
    let newUrl = "(recovered)";
    if (apply) {
      const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
      let media = await Media.findOne({ sha256 }).select("_id");
      if (!media) media = await Media.create({ data: buffer, contentType, size: buffer.length, filename: `${id}`.slice(0, 120), sha256 });
      newUrl = `/api/media/${media._id}`;
    }
    images.push(newUrl);
    fixed++;
  }
  console.log(`${lost.length ? "!!" : "OK"}  ${product.name}: ${images.length} recovered${lost.length ? `, ${lost.length} NOT found` : ""}`);
  if (apply) await Product.updateOne({ _id: product._id }, { $set: { images } });
}
console.log(`\nRecovered ${fixed} photos. Not found: ${missing}.`);
await mongoose.disconnect();

