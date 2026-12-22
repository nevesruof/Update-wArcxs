import { fetchJson } from "./http.js";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let access = null;

function token(client, secret) {
  access ||= fetchJson("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: client, client_secret: secret, grant_type: "client_credentials" })
  }).then(
    (answer) => answer.access_token,
    (error) => {
      access = null;
      throw error;
    }
  );
  return access;
}

export async function igdb(path, body) {
  const client = process.env.IGDB_CLIENT_ID?.trim();
  const secret = process.env.IGDB_CLIENT_SECRET?.trim();
  if (!client || !secret) throw new Error("Falta la clave de IGDB");

  for (let again = true; ; again = false) {
    const response = await fetch(`https://api.igdb.com/v4/${path}`, {
      method: "POST",
      headers: { "Client-ID": client, Authorization: `Bearer ${await token(client, secret)}`, "Content-Type": "text/plain" },
      body,
      signal: AbortSignal.timeout(8000)
    });
    if (response.ok) return response.json();
    if (response.status === 401) access = null;
    if (!again || ![401, 429].includes(response.status)) throw new Error(`IGDB respondió ${response.status}`);
    if (response.status === 429) await wait(1100);
  }
}
