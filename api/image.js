import { rateLimit } from "../lib/http.js";

const HOSTS = [/^i\.scdn\.co$/, /^is\d+-ssl\.mzstatic\.com$/, /^cdn\.stats\.fm$/, /(^|\.)lastfm\.freetls\.fastly\.net$/, /^images\.igdb\.com$/, /^image\.api\.playstation\.com$/, /(^|\.)steamstatic\.com$/, /^steamcdn-a\.akamaihd\.net$/, /^cdn\.discordapp\.com$/, /^media\.discordapp\.net$/, /(^|\.)rbxcdn\.com$/];

export default async function image(req, res) {
  let url;
  try {
    url = new URL(new URL(req.url, "http://localhost").searchParams.get("u") || "");
  } catch {
    return res.status(400).end();
  }
  if (url.protocol !== "https:" || !HOSTS.some((host) => host.test(url.hostname))) return res.status(400).end();

  try {
    rateLimit(req, "image", 300);
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const type = response.headers.get("content-type") || "";
    if (!response.ok || !type.startsWith("image/")) return res.status(502).end();
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > 5000000) return res.status(413).end();
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", url.hostname === "images.igdb.com" ? "public, max-age=2592000, s-maxage=31536000, immutable" : "public, max-age=86400, s-maxage=604800");
    return res.status(200).end(body);
  } catch (error) {
    return res.status(error.status === 429 ? 429 : 502).end();
  }
}
