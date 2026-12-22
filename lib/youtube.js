const ID = /^[\w-]{11}$/;

async function apiSearch(query, key) {
  const params = new URLSearchParams({ key, part: "snippet", type: "video", videoEmbeddable: "true", videoSyndicated: "true", maxResults: "5", q: query });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(String(response.status));
  const { items = [] } = await response.json();
  return items.map((item) => item.id?.videoId).filter((id) => ID.test(id || ""));
}

async function pageSearch(query) {
  const response = await fetch(`https://www.youtube.com/results?${new URLSearchParams({ search_query: query, sp: "EgIQAQ==" })}`, {
    headers: {
      "Accept-Language": "en-US,en;q=0.9",
      Cookie: "CONSENT=YES+1; SOCS=CAI",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error(String(response.status));
  const found = (await response.text()).matchAll(/"videoRenderer":\{"videoId":"([\w-]{11})"/g);
  return [...new Set(Array.from(found, (match) => match[1]))].slice(0, 5);
}

export async function findVideos(track, artist) {
  const query = `${artist} ${track} official audio`;
  const key = process.env.YOUTUBE_API_KEY?.trim();
  const ids = key ? await apiSearch(query, key).catch(() => null) : null;
  if (ids || process.env.YOUTUBE_SCRAPE_FALLBACK?.toLowerCase() === "off") return ids || [];
  return pageSearch(query).catch(() => []);
}
