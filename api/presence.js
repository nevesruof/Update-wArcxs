import { endpoint } from "../lib/http.js";
import { readPresence } from "../lib/bot.js";

// who i am is true even when the bot cannot see what i am doing
export default endpoint(
  async () => {
    const { discord_user: user, ...data } = (await readPresence())?.data || {};
    return data.known && !data.stale ? { success: true, user, data } : { success: false, user };
  },
  { maxAge: 5, staleWhileRevalidate: 15 }
);
