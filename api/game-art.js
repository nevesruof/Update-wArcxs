import { endpoint } from "../lib/http.js";
import { readHistory } from "../lib/bot.js";
import { gameArt } from "../lib/game-art.js";

const FOUND = "public, s-maxage=86400, stale-while-revalidate=2592000";
const MISSED = "public, s-maxage=3600, stale-while-revalidate=86400";
const FAILED = "public, s-maxage=30";

// solo busco juegos que el bot ya vio, asi nadie usa esto para buscar lo que quiera
export default endpoint(async (params, req, res) => {
  const ids = new Set(params.getAll("id").slice(0, 8));
  const history = await readHistory();
  const games = (history?.games || []).filter((game) => ids.has(game.id));
  const art = await gameArt(games);
  res.setHeader("Cache-Control", !history || art.some((game) => game.retry) ? FAILED : art.every((game) => game.cover) ? FOUND : MISSED);
  return art;
});
