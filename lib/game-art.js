import { cached, fetchJson } from "./http.js";
import { igdb } from "./igdb.js";

const DAY = 86400;
const HOUR = 3600;
export const MOMENT = 30;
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

function sameGame(name, games, others = []) {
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
  const full = await igdb("games", `fields name,${size("cover")},${size("artworks")},artworks.artwork_type,artworks.image_type,${size("screenshots")}; where id = (${ids.join()}); limit ${ids.length};`);
  return new Map([...picks].map(([name, id]) => [name, full.find((game) => game.id === id)]));
}

const KEY_ART = [3, 2, 1];
const igdbImage = (image) => image && `https://images.igdb.com/igdb/image/upload/t_1080p/${image.image_id}.jpg`;
const isWide = ({ width, height }) => width >= 1200 && width / height > 1.4 && width / height < 2.4;
const closest = (list) => list.sort((a, b) => Math.abs(a.width / a.height - 16 / 9) - Math.abs(b.width / b.height - 16 / 9) || b.width - a.width)[0];

function igdbArt({ cover, artworks = [], screenshots = [] }) {
  const wide = artworks.filter(isWide);
  const art = KEY_ART.map((kind) => closest(wide.filter((image) => (image.artwork_type ?? image.image_type) === kind))).find(Boolean);
  const sharp = cover?.height >= 480;
  return { cover: sharp ? igdbImage(cover) : null, small: sharp ? null : igdbImage(cover), wide: igdbImage(art), scene: igdbImage(screenshots.find(isWide)) };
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

async function steamArt(name) {
  const query = new URLSearchParams({ term: tidy(name), l: "english", cc: "us" });
  const { items = [] } = await fetchJson(`https://store.steampowered.com/api/storesearch/?${query}`);
  const apps = items.filter((item) => item.type === "app");
  const app = apps.find((item) => plain(item.name) === plain(name)) || apps.find((item) => titlesOf(item.name).some((title) => plain(title) === plain(name)));
  if (!app) return {};

  // sin esto steam manda la portada con el anuncio de la semana encima
  const wanted = { ids: [{ appid: app.id }], context: { language: "english", country_code: "US" }, data_request: { include_assets_without_overrides: true } };
  const { response } = await fetchJson(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1?${new URLSearchParams({ input_json: JSON.stringify(wanted) })}`);
  const assets = response?.store_items?.[0]?.assets_without_overrides || {};
  const file = (name) => name && `https://shared.akamai.steamstatic.com/store_item_assets/${assets.asset_url_format.replace("${FILENAME}", name)}`;
  return { cover: file(assets.library_capsule_2x), wide: file(assets.main_capsule_2x || assets.main_capsule) };
}

async function discordIcon({ applicationId }) {
  if (!/^\d{5,25}$/.test(applicationId || "")) return null;
  const { icon } = await fetchJson(`https://discord.com/api/v10/applications/${applicationId}/rpc`);
  return icon && `https://cdn.discordapp.com/app-icons/${applicationId}/${icon}.png?size=512`;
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
    let hold = DAY;
    const attempt = (job, shortest) =>
      job.catch((error) => {
        console.warn("portada", game.name, error.message);
        hold = Math.min(hold, shortest);
        return null;
      });

    if (game.platform === "Roblox") {
      const { cover, wide } = (await attempt(robloxArt(game), MOMENT)) || {};
      return { id: game.id, cover: cover || wide || null, wide: wide || cover || null, hold };
    }

    const known = (await attempt(find(game.name), MOMENT)) || {};
    const art = igdbArt(known);
    let { cover, wide } = art;
    if (!cover || !wide) {
      const steam = (await attempt(steamArt(known.name || game.name), HOUR)) || {};
      const square = playstationArt(game.image);
      cover ||= steam.cover || square || art.small;
      wide ||= steam.wide || art.scene || square;
      if (!cover && !wide) cover = await attempt(discordIcon(game), HOUR);
    }
    return { id: game.id, cover: cover || wide || null, wide: wide || cover || null, hold: cover || wide ? hold : Math.min(hold, HOUR) };
  };

  return Promise.all(games.map((game) => cached(`art:${game.id}:${plain(game.name)}`, (art) => art.hold * 1000, () => look(game))));
}
