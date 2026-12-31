// Product photos: upload (admin) and serve (public).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import Media, { MEDIA_URL_PATTERN } from "../models/Media.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import { env } from "../config/env.js";
import { PHOTO_WIDTHS, resizedPhoto } from "../services/photoSizes.js";
import { videosDir } from "../config/videos.js";
import { badRequest, notFound } from "../utils/httpError.js";
import { isObjectId, line } from "../utils/validate.js";

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB — the admin panel shrinks photos well below this

// Decide the type from the file's first bytes, not from what the browser claims.
function detectImageType(buffer) {
  if (buffer.length < 12) return null;

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";

  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((byte, index) => buffer[index] === byte)) return "image/png";

  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5 },
});

// POST /api/admin/media  (multipart form, field "image") -> { id, url }
export function uploadMedia(req, res, next) {
  upload.single("image")(req, res, async (error) => {
    try {
      if (error) {
        throw badRequest(
          error.code === "LIMIT_FILE_SIZE"
            ? "That image is too large. Please use one under 4 MB."
            : "The image could not be uploaded. Please try again.",
        );
      }

      if (!req.file?.buffer?.length) throw badRequest("Please choose an image to upload.");

      const contentType = detectImageType(req.file.buffer);
      if (!contentType) throw badRequest("Please upload a JPG, PNG or WebP image.");

      const sha256 = crypto.createHash("sha256").update(req.file.buffer).digest("hex");

      // The same photo uploaded again reuses the copy we already have.
      let media = await Media.findOne({ sha256 }).select("_id");

      if (!media) {
        media = await Media.create({
          data: req.file.buffer,
          contentType,
          size: req.file.buffer.length,
          filename: line(req.file.originalname, 120),
          sha256,
        });
      }

      res.status(201).json({ id: media._id.toString(), url: `/api/media/${media._id}` });
    } catch (failure) {
      next(failure);
    }
  });
}

// ---------- VIDEOS (saved as files in the server's videos folder) ----------
const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
const VIDEO_EXTENSIONS = { "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm" };

// Checks the file's first bytes: MP4/MOV have "ftyp" at byte 4, WebM starts 1A 45 DF A3.
function looksLikeVideo(file) {
  const handle = fs.openSync(file, "r");
  const head = Buffer.alloc(12);
  fs.readSync(handle, head, 0, 12, 0);
  fs.closeSync(handle);
  return head.toString("ascii", 4, 8) === "ftyp" || head.readUInt32BE(0) === 0x1a45dfa3;
}

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, done) => done(null, videosDir),
    filename: (req, file, done) =>
      done(null, `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${VIDEO_EXTENSIONS[file.mimetype]}`),
  }),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1, fields: 5 },
  fileFilter: (req, file, done) => done(null, Boolean(VIDEO_EXTENSIONS[file.mimetype])),
});

// POST /api/admin/media/video  (multipart form, field "video") -> { url }
export function uploadVideo(req, res, next) {
  if (!videosDir) {
    return res.status(503).json({
      message: "The videos folder wasn't found on the server. Set VIDEOS_DIR in the environment variables.",
    });
  }

  videoUpload.single("video")(req, res, (error) => {
    try {
      if (error) {
        throw badRequest(
          error.code === "LIMIT_FILE_SIZE"
            ? "That video is over 100 MB. Please compress it first."
            : "The video could not be uploaded. Please try again.",
        );
      }
      if (!req.file) throw badRequest("Please choose an MP4, MOV or WebM video.");

      if (!looksLikeVideo(req.file.path)) {
        fs.rmSync(req.file.path, { force: true });
        throw badRequest("That file isn't a playable MP4, MOV or WebM video.");
      }

      res.status(201).json({ url: `/videos/${path.basename(req.file.path)}` });
    } catch (failure) {
      if (req.file?.path) fs.rmSync(req.file.path, { force: true });
      next(failure);
    }
  });
}

// GET /api/media/:id — the image itself
export async function serveMedia(req, res) {
  if (!isObjectId(req.params.id)) throw notFound("Image not found.");

  const media = await Media.findById(req.params.id);
  if (!media) throw notFound("Image not found.");

  // ?w=800 asks for a smaller copy; any other width gets the original.
  const width = PHOTO_WIDTHS.find((size) => String(size) === req.query.w);
  const small = width ? await resizedPhoto(media.sha256, width, media.data) : null;
  const etag = `"${media.sha256.slice(0, 32)}${small ? `-${width}` : ""}"`;

  // An image never changes once stored, so browsers can keep it for a year.
  res.set({
    "Content-Type": small ? "image/webp" : media.contentType,
    // A small copy that couldn't be made is asked for again the next day.
    "Cache-Control":
      width && !small ? "public, max-age=86400" : "public, max-age=31536000, immutable",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "X-Content-Type-Options": "nosniff",
    ETag: etag,
  });

  if (req.get("if-none-match") === etag) return res.status(304).end();

  res.send(small || media.data);
}

// POST /api/admin/media/cloudinary-signature
// The admin panel uploads photos and videos straight from the browser to
// Cloudinary (big videos never pass through this server). This signs that
// upload so only a logged-in admin can use your Cloudinary account.
export function cloudinarySignature(req, res) {
  const { cloudName, apiKey, apiSecret, folder } = env.cloudinary;

  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({
      message: "Cloudinary isn't set up (CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET).",
      configured: false,
    });
  }

  const timestamp = Math.floor(Date.now() / 1000);
  // Cloudinary signs the parameters in alphabetical order, then the secret.
  const signature = crypto
    .createHash("sha1")
    .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
    .digest("hex");

  res.set("Cache-Control", "no-store");
  res.json({ configured: true, cloudName, apiKey, folder, timestamp, signature });
}

// Removes uploaded photos that nothing uses any more. A photo is kept while
// any product shows it or any past order still refers to it.
export async function deleteUnusedMedia(urls = []) {
  for (const url of urls) {
    const id = MEDIA_URL_PATTERN.exec(String(url))?.[1];
    if (!id) continue;

    const stillUsed =
      (await Product.exists({ images: url })) || (await Order.exists({ "items.image": url }));

    if (!stillUsed) await Media.deleteOne({ _id: id });
  }
}
