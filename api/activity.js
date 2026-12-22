import { endpoint } from "../lib/http.js";
import { readHistory } from "../lib/bot.js";

export default endpoint(
  async () => {
    const history = await readHistory();
    if (!history) return { success: false, games: [], songs: [] };
    return {
      success: true,
      games: history.games,
      songs: history.songs.map((song) => ({
        id: `song:${song.sessionId}`,
        track: song.name,
        artist: song.artist || "",
        cover: song.image || null,
        listenedAt: Math.round(song.lastSeen * 1000)
      }))
    };
  },
  { maxAge: 15, staleWhileRevalidate: 45 }
);
