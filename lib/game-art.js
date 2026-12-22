import { cached, fetchJson } from "./http.js";
import { igdb } from "./igdb.js";

const HOUR = 3600 * 1000;
const FULL_GAMES = [0, 2, 4, 8, 9, 10, 11];
const EDITION = /[\s:–—-]+(?:(?:the|standard|deluxe|digital|gold|ultimate|definitive|complete|premium|online|enhanced|legendary|anniversary|special|limited|game|of|year|goty|java|bedrock|cross-gen|\d+th)[\s-]+)*(?:edition|bundle)$|\s+(?:enhanced|legacy|goty|for windows|(?:for )?ps[45])$/i;

const tidy = (name) =>
  String(name || "")
    .replace(/[™®©]/g, "")
    .replace(/’/g, "'")
    .replace(/[[(][^\])]*[\])]/g, " ")
    .replace(/^Tom Clancy's\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();

const plain = (name) =>
  tidy(name)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const titlesOf = (name) => [...new Set([tidy(name), tidy(name).replace(EDITION, "")])].filter((title) => plain(title));
const wordsOf = (title) => (title.match(/[\p{L}\p{N}]+/gu) || []).filter((word) => (word.length > 1 || /\d/.test(word)) && !/^and$/i.test(word));
const quote = (text) => `"${text.replace(/[\\"]/g, "\\$&")}"`;

// varios juegos comparten nombre: descarto los que casi nadie conoce y me quedo con el mas nuevo, que es el que se juega hoy
function best(list) {
  const votes = (game) => game.total_rating_count || 0;
  const most = Math.max(...list.map(votes));
  return list
    .filter((game) => votes(game) * 20 >= most)
    .sort((a, b) => Boolean(a.version_parent) - Boolean(b.version_parent) || (b.first_release_date || 0) - (a.first_release_date || 0) || votes(b) - votes(a))[0];
}

export function sameGame(name, games, others = []) {
  for (const title of titlesOf(name)) {
    const equal = (row) => plain(row.name) === plain(title);
    const found = games.filter(equal);
    if (found.length) return best(found);
    const known = others.filter(equal).map((row) => row.game);
    if (known.length) return best(known);
  }
  return null;
}

// igdb guarda "ghost recon: wildlands" y el juego dice "ghost recon wildlands", por eso tambien pregunto palabra por palabra
async function searchGames(names) {
  const about = "name,game_type,version_parent,first_release_date,total_rating_count";
  const kinds = `game_type = (${FULL_GAMES.join()})`;
  const titles = [...new Set(names.flatMap((name) => [String(name).replace(/[™®©]/g, "").trim(), ...titlesOf(name)]))];
  const equal = titles.map((title) => `name ~ ${quote(title)}`).join(" | ");
  const loose = names.map((name) => wordsOf(titlesOf(name).at(-1) || "")).filter((words) => words.length > 1);
  const answer = await igdb("multiquery", [
    `query games "same" { fields ${about}; where ${kinds} & (${equal}); limit 500; };`,
    `query alternative_names "other" { fields name,${about.split(",").map((field) => `game.${field}`).join()}; where ${equal}; limit 500; };`,
    ...loose.map((words, i) => `query games "words${i}" { fields ${about}; where ${kinds} & ${words.map((word) => `name ~ *${quote(word)}*`).join(" & ")}; sort total_rating_count desc; limit 50; };`)
  ].join("\n"));

  const rows = (test) => answer.filter((block) => test(block.name)).flatMap((block) => block.result || []);
  const games = rows((name) => name !== "other");
  const others = rows((name) => name === "other").filter((row) => FULL_GAMES.includes(row.game?.game_type));
  const picks = new Map(names.map((name) => [name, sameGame(name, games, others)?.id]));

  const ids = [...new Set(picks.values())].filter(Boolean);
  if (!ids.length) return new Map();
  const size = (field) => ["image_id", "width", "height"].map((name) => `${field}.${name}`).join();
  const full = await igdb("games", `fields ${size("cover")},${size("artworks")},artworks.artwork_type,artworks.image_type,${size("screenshots")}; where id = (${ids.join()}); limit ${ids.length};`);
  return new Map([...picks].map(([name, id]) => [name, full.find((game) => game.id === id)]));
}

const KEY_ART = [3, 2, 1];
const igdbImage = (image) => image && `https://images.igdb.com/igdb/image/upload/t_1080p/${image.image_id}.jpg`;
const isWide = ({ width, height }) => width >= 1200 && width / height > 1.4 && width / height < 2.4;
const closest = (list) => list.sort((a, b) => Math.abs(a.width / a.height - 16 / 9) - Math.abs(b.width / b.height - 16 / 9) || b.width - a.width)[0];

export function igdbArt({ cover, artworks = [], screenshots = [] } = {}) {
  const wide = artworks.filter(isWide);
  const art = KEY_ART.map((kind) => closest(wide.filter((image) => (image.artwork_type ?? image.image_type) === kind))).find(Boolean);
  const sharp = cover?.height >= 480;
  return { cover: sharp ? igdbImage(cover) : null, small: sharp ? null : igdbImage(cover), wide: igdbImage(art || screenshots.find(isWide)) };
}

async function findUniverse(name) {
  const query = new URLSearchParams({ searchQuery: name, sessionId: crypto.randomUUID(), pageType: "all" });
  const { searchResults = [] } = await fetchJson(`https://apis.roblox.com/search-api/omni-search?${query}`);
  return searchResults.flatMap((group) => group.contents || []).find((item) => item.universeId && plain(item.name) === plain(name))?.universeId;
}

async function robloxArt({ name, universeId }) {
  const id = universeId || (await findUniverse(name));
  if (!id) return {};
  const base = "https://thumbnails.roblox.com/v1/games";
  const [icons, scenes] = await Promise.all([
    fetchJson(`${base}/icons?universeIds=${id}&size=512x512&format=Png&isCircular=false`),
    fetchJson(`${base}/multiget/thumbnails?universeIds=${id}&countPerUniverse=1&defaults=true&size=768x432&format=Png&isCircular=false`)
  ]);
  const ready = (list) => list?.find((image) => image.state === "Completed")?.imageUrl;
  return { cover: ready(icons.data), wide: ready(scenes.data?.[0]?.thumbnails) };
}

const playstationArt = (image) => {
  const path = String(image || "").split("/https/image.api.playstation.com/")[1];
  return path && `https://image.api.playstation.com/${path}`;
};

async function firstAlive(urls) {
  for (const url of urls) {
    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(4000) }).catch(() => null);
    if (response?.ok) return url;
  }
}

async function steamArt(name, app) {
  let id = app?.third_party_skus?.find((entry) => entry.distributor === "steam" && /^\d+$/.test(entry.sku))?.sku;
  if (!id) {
    const query = new URLSearchParams({ term: tidy(name), l: "english", cc: "us" });
    const { items = [] } = await fetchJson(`https://store.steampowered.com/api/storesearch/?${query}`);
    id = items.find((item) => item.type === "app" && plain(item.name) === plain(name))?.id;
  }
  if (!id) return {};
  const file = (image) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/${image}`;
  const [cover, wide] = await Promise.all([firstAlive([file("library_600x900_2x.jpg")]), firstAlive([file("capsule_616x353_2x.jpg"), file("capsule_616x353.jpg")])]);
  return { cover, wide };
}

async function storeArt(game) {
  const square = playstationArt(game.image);
  if (square) return { cover: square, wide: square };
  const app = /^\d{5,25}$/.test(game.applicationId || "") ? await fetchJson(`https://discord.com/api/v10/applications/${game.applicationId}/rpc`).catch(() => null) : null;
  const steam = await steamArt(game.name, app).catch(() => ({}));
  const icon = app?.icon && `https://cdn.discordapp.com/app-icons/${game.applicationId}/${app.icon}.png?size=512`;
  return { cover: steam.cover || icon, wide: steam.wide || icon };
}

export function gameArt(games) {
  const names = [];
  let search;
  const find = (name) => {
    names.push(name);
    search ||= Promise.resolve().then(() => searchGames(names));
    return search.then((found) => found.get(name));
  };

  const look = async (game) => {
    let art, retry = false;
    try {
      art = game.platform === "Roblox" ? await robloxArt(game) : igdbArt(await find(game.name));
    } catch (error) {
      console.warn("portada", game.name, error.message);
      art = {};
      retry = true;
    }
    if (game.platform !== "Roblox" && !(art.cover && art.wide)) {
      const store = await storeArt(game);
      art = { cover: art.cover || store.cover || art.small, wide: art.wide || store.wide };
    }
    return { id: game.id, cover: art.cover || art.wide || null, wide: art.wide || art.cover || null, retry };
  };

  return Promise.all(games.map((game) => cached(`art:${game.id}:${plain(game.name)}`, (art) => (art.retry ? 60000 : art.cover ? 24 * HOUR : 6 * HOUR), () => look(game))));
}
