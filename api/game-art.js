import { endpoint } from "../lib/http.js";
import { readHistory } from "../lib/bot.js";
import { gameArt } from "../lib/game-art.js";

// solo busco juegos que el bot ya vio, asi nadie usa esto para buscar lo que quiera
export default endpoint(
  async (params) => {
    const ids = new Set(params.getAll("id").slice(0, 10));
    const games = ((await readHistory())?.games || []).filter((game) => ids.has(game.id));
    return Promise.all(games.map(async (game) => ({ id: game.id, image: await gameArt(game).catch(() => null) })));
  },
  { maxAge: 300, staleWhileRevalidate: 3600 }
);
