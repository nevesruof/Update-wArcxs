import { endpoint } from "../lib/http.js";
import { readHistory } from "../lib/bot.js";
import { gameArt, MOMENT } from "../lib/game-art.js";

// solo busco juegos que el bot ya vio, asi nadie usa esto para buscar lo que quiera
export default endpoint(async (params, req, res) => {
  const ids = new Set(params.getAll("id").slice(0, 8));
  const games = ((await readHistory())?.games || []).filter((game) => ids.has(game.id));
  const art = await gameArt(games);
  const hold = games.length === ids.size ? Math.min(86400, ...art.map((game) => game.hold)) : MOMENT;
  res.setHeader("Cache-Control", `public, s-maxage=${hold}${hold > MOMENT ? ", stale-while-revalidate=2592000" : ""}`);
  return art.map(({ id, cover, wide, hold }) => ({ id, cover, wide, retry: hold === MOMENT }));
});
