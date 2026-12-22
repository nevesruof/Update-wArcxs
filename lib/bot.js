import { cached, fetchJson } from "./http.js";

const BOT = process.env.ACTIVITY_BOT_URL?.trim() || "http://fi10.bot-hosting.cloud:25169";

// a bot that is down stays down for a while: i remember it so every visitor does not wait for the same timeout
function read(path, fresh) {
  const token = process.env.ACTIVITY_BOT_TOKEN?.trim();
  return cached(`bot:${path}`, (value) => (value ? fresh : 10000), () =>
    fetchJson(new URL(path, BOT), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(5000)
    }).catch(() => null)
  );
}

export const readPresence = () => read("/api/presence", 4000);
export const readHistory = () => read("/api/history", 15000);
