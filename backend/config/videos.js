// Where product and homepage videos live on the server.
// On Hostinger this is a "videos" folder outside the app (set VIDEOS_DIR in
// Environment variables) so redeploys never delete the videos.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(__dirname, "..");

export const videosDir =
  [
    process.env.VIDEOS_DIR,
    path.resolve(BACKEND, "..", "videos"),
    path.resolve(BACKEND, "..", "..", "videos"),
    path.resolve(BACKEND, "..", "..", "..", "videos"),
    path.resolve(BACKEND, "..", "..", "..", "..", "videos"),
  ].find((dir) => dir && fs.existsSync(dir)) || "";

// Addresses of videos stored here look like "/videos/<file name>".
export const LOCAL_VIDEO_PATTERN = /^\/videos\/[A-Za-z0-9._-]+$/;
