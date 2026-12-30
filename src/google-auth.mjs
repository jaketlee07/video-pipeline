// Sign-in to your own Google account, so `npm run performance` can read the
// channel's private YouTube Analytics (impressions, click-through rate, the
// retention curve and traffic sources) and `npm run upload` can put a finished
// video up at the time the owner names. The upload access (youtube.force-ssl)
// can also edit and delete videos, comments and captions; the pipeline only ever
// uploads, sets the thumbnail, captions and schedule, and posts the pinned comment.
// (Added 2026-12-30 at the owner's request; until then the sign-in was read-only.)
//
//   npm run youtube:auth      opens Google's consent page in the browser; sign in
//                             with the channel's account and allow it. The refresh
//                             token goes into .env as GOOGLE_REFRESH_TOKEN (never
//                             printed). Run it again if Google says it expired.
//
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env, from a Desktop app OAuth
// client (see .env.example). While the Google Cloud app is in "Testing", Google
// expires the sign-in after 7 days, so run this again then, or move the app to
// "In production" (it stays unverified, which is fine for your own account).
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { loadEnv, setEnvValue } from "./env.mjs";

export const UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
export const SCOPES = ["https://www.googleapis.com/auth/yt-analytics.readonly", "https://www.googleapis.com/auth/youtube.readonly", UPLOAD_SCOPE];
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export const hasGoogleSignIn = () => {
  const env = loadEnv();
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN);
};

let cached = null;

// A short-lived access token from the saved refresh token, or null when there's
// no sign-in yet. Throws with what to do when Google refuses it.
export async function accessToken() {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const env = loadEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REFRESH_TOKEN) return null;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json();
  if (!res.ok) {
    if (json.error === "invalid_grant") throw new Error("Google's sign-in has expired or was revoked. Run: npm run youtube:auth");
    throw new Error(`Google sign-in: ${json.error_description ?? json.error ?? res.status}`);
  }
  cached = { token: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return cached.token;
}

// A GET to a Google API with the signed-in account. Errors never include the token.
export async function googleGet(url, params = {}) {
  const token = await accessToken();
  if (!token) throw new Error("Not signed in to Google. Run: npm run youtube:auth");
  const query = new URLSearchParams(params);
  let res;
  try {
    res = await fetch(`${url}?${query}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
  } catch (err) {
    throw new Error(`Couldn't reach Google (${err.cause?.code ?? err.name}).`);
  }
  const json = await res.json();
  if (!res.ok) throw new Error(`${new URL(url).pathname}: ${json.error?.message ?? res.status}`);
  return json;
}

// A POST of JSON to a Google API with the signed-in account.
export async function googlePost(url, body) {
  const token = await accessToken();
  if (!token) throw new Error("Not signed in to Google. Run: npm run youtube:auth");
  let res;
  try {
    res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  } catch (err) {
    throw new Error(`Couldn't reach Google (${err.cause?.code ?? err.name}).`);
  }
  const json = await res.json();
  if (!res.ok) throw new Error(`${new URL(url).pathname}: ${json.error?.message ?? res.status}`);
  return json;
}

// Downloads a file a Google API points to (a bulk report), as text, gunzipped if
// it comes compressed.
export async function googleDownload(url) {
  const token = await accessToken();
  if (!token) throw new Error("Not signed in to Google. Run: npm run youtube:auth");
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60000) });
  } catch (err) {
    throw new Error(`Couldn't reach Google (${err.cause?.code ?? err.name}).`);
  }
  if (!res.ok) throw new Error(`Report download: ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  return (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString("utf8");
}

const base64url = (buffer) => buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// The loopback sign-in for a Desktop app client: a one-off local page catches
// Google's redirect, with PKCE so the code is useless to anything else.
async function signIn() {
  const env = loadEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new Error("Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env first (see .env.example for how to make them).");
  }
  const verifier = base64url(randomBytes(48));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  const state = base64url(randomBytes(16));

  const { code, redirectUri } = await new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname !== "/") {
        res.writeHead(404).end();
        return;
      }
      const error = url.searchParams.get("error");
      const ok = !error && url.searchParams.get("state") === state && url.searchParams.get("code");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<p style="font:16px system-ui;margin:3em">${ok ? "Signed in. You can close this tab and go back to the terminal." : "Sign-in didn't finish. Go back to the terminal."}</p>`);
      server.close();
      if (ok) resolve({ code: url.searchParams.get("code"), redirectUri: `http://127.0.0.1:${port}` });
      else reject(new Error(error ? `Google said: ${error}` : "The sign-in came back without a matching code."));
    });
    let port;
    server.listen(0, "127.0.0.1", () => {
      port = server.address().port;
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      auth.search = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: `http://127.0.0.1:${port}`,
        response_type: "code",
        scope: SCOPES.join(" "),
        access_type: "offline",
        prompt: "consent",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state,
      });
      console.log("Opening Google's sign-in page in your browser. Sign in with the channel's account and allow every box: reading analytics, and managing YouTube (for npm run upload).");
      console.log("If it doesn't open, paste this link into the browser:\n");
      console.log(`  ${auth}\n`);
      spawnSync("open", [auth.toString()]);
    });
    setTimeout(() => {
      server.close();
      reject(new Error("No sign-in within 5 minutes. Run npm run youtube:auth again."));
    }, 5 * 60_000).unref();
  });

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Google wouldn't finish the sign-in: ${json.error_description ?? json.error ?? res.status}`);
  if (!json.refresh_token) throw new Error("Google sent no refresh token. Remove the app's access at myaccount.google.com/permissions and run this again.");
  const granted = (json.scope ?? "").split(" ");
  const missing = SCOPES.filter((s) => !granted.includes(s));
  if (missing.length) throw new Error(`Access wasn't allowed for: ${missing.map((s) => s.split("/").pop()).join(", ")}. Run it again and tick every box.`);
  setEnvValue("GOOGLE_REFRESH_TOKEN", json.refresh_token);

  // Which channel that is, as a check.
  const channels = await googleGet("https://www.googleapis.com/youtube/v3/channels", { part: "snippet,statistics", mine: "true" });
  const channel = channels.items?.[0];
  console.log(
    channel
      ? `\nDone: signed in as the channel "${channel.snippet.title}" (${Number(channel.statistics.subscriberCount ?? 0).toLocaleString("en-US")} subscribers). The sign-in is saved in .env as GOOGLE_REFRESH_TOKEN; it can read analytics and upload.\n  Next: npm run performance, or npm run upload`
      : "\nSigned in, but that Google account has no YouTube channel. Run it again and pick the channel's account (or its Brand Account).",
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  signIn().catch((err) => {
    console.error(`\n${err.message}`);
    process.exit(1);
  });
}
