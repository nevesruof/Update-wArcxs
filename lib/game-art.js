import { cached, fetchJson } from "./http.js";

const HOUR = 3600 * 1000;

const slug = (name) =>
  String(name || "")
    .normalize("NFKD")
    .replace(/[™®]/g, "")
    .replace(/^Tom Clancy['’]s\s+/i, "")
    .replace(/[[(][^\])]*[\])]/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// a search always answers something, so i check it is the same game before showing its picture
function sameGame(list, name) {
  const wanted = slug(name);
  return list.find((game) => slug(game.name) === wanted) || list.find((game) => slug(game.name).startsWith(`${wanted} `));
}

function twitchToken(client, secret) {
  return cached("twitch:token", 24 * HOUR, async () => {
    const query = new URLSearchParams({ client_id: client, client_secret: secret, grant_type: "client_credentials" });
    return (await fetchJson(`https://id.twitch.tv/oauth2/token?${query}`, { method: "POST" })).access_token;
  });
}

async function igdbArt(name) {
  const client = process.env.IGDB_CLIENT_ID?.trim();
  const secret = process.env.IGDB_CLIENT_SECRET?.trim();
  if (!client || !secret) return null;

  const found = await fetchJson("https://api.igdb.com/v4/games", {
    method: "POST",
    headers: { "Client-ID": client, Authorization: `Bearer ${await twitchToken(client, secret)}`, "Content-Type": "text/plain" },
    body: `search "${name.replace(/[\\"]/g, "\\$&")}"; fields name,screenshots.image_id,cover.image_id; limit 10;`
  });
  const game = sameGame(found, name);
  const [shot, cover] = [game?.screenshots?.[0]?.image_id, game?.cover?.image_id];
  const picture = (size, id) => `https://images.igdb.com/igdb/image/upload/t_${size}/${id}.jpg`;
  return shot ? picture("1080p", shot) : cover ? picture("cover_big", cover) : null;
}

async function steamArt(name, app) {
  let id = app?.third_party_skus?.find((entry) => entry.distributor === "steam" && /^\d+$/.test(entry.sku))?.sku;
  if (!id) {
    const query = new URLSearchParams({ term: name, l: "english", cc: "us" });
    const search = await fetchJson(`https://store.steampowered.com/api/storesearch/?${query}`);
    id = search.items?.find((item) => item.type === "app" && slug(item.name) === slug(name))?.id;
  }
  if (!id) return null;

  const { success, data } = (await fetchJson(`https://store.steampowered.com/api/appdetails?appids=${id}&l=english&cc=us`))[id] || {};
  return success && data.type === "game" ? data.background_raw || data.background || data.header_image : null;
}

async function findUniverse(name) {
  const query = new URLSearchParams({ searchQuery: name, sessionId: crypto.randomUUID(), pageType: "all" });
  const { searchResults = [] } = await fetchJson(`https://apis.roblox.com/search-api/omni-search?${query}`);
  return sameGame(searchResults.flatMap((group) => group.contents || []).filter((item) => item.universeId), name)?.universeId;
}

async function robloxArt({ name, universeId }) {
  const id = universeId || (await findUniverse(name));
  if (!id) return null;
  const query = `universeIds=${id}&countPerUniverse=1&defaults=true&size=768x432&format=Png&isCircular=false`;
  const { data } = await fetchJson(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?${query}`);
  return data?.[0]?.thumbnails?.find((image) => image.state === "Completed")?.imageUrl || null;
}

async function discordApp(id) {
  return /^\d{5,25}$/.test(id || "") ? fetchJson(`https://discord.com/api/v10/applications/${id}/rpc`) : null;
}

export function gameArt(game) {
  return cached(
    `art:${game.id}:${slug(game.name)}`,
    (art) => (art ? 24 * HOUR : HOUR),
    async () => {
      if (game.platform === "Roblox") return robloxArt(game).catch(() => null);
      const igdb = await igdbArt(game.name).catch(() => null);
      if (igdb) return igdb;
      const app = await discordApp(game.applicationId).catch(() => null);
      const icon = app?.icon ? `https://cdn.discordapp.com/app-icons/${game.applicationId}/${app.icon}.png?size=512` : null;
      return (await steamArt(game.name, app).catch(() => null)) || icon || game.image;
    }
  );
}
