const cloud = process.env.CLOUDINARY_CLOUD_NAME;
const key = process.env.CLOUDINARY_API_KEY;
const secret = process.env.CLOUDINARY_API_SECRET;

console.log('Using cloud:', cloud || '(missing - check .env names)');

const auth = Buffer.from(`${key}:${secret}`).toString('base64');
const res = await fetch(
  `https://api.cloudinary.com/v1_1/${cloud}/resources/image?max_results=5`,
  { headers: { Authorization: `Basic ${auth}` } }
);
const body = await res.json();

if (res.ok) {
  console.log('API WORKS:', body.resources.map(r => r.secure_url));
} else {
  console.log('API BLOCKED:', res.status, body.error?.message);
}
