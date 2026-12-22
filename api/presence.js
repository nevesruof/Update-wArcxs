import { endpoint } from "../lib/http.js";
import { readPresence } from "../lib/bot.js";

export default endpoint(
  async () => {
    const { discord_user: user, ...data } = (await readPresence())?.data || {};
    return data.known && !data.stale ? { success: true, user, data } : { success: false, user };
  },
  { maxAge: 5, staleWhileRevalidate: 15 }
);
