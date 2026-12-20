// Checks Jewish holy-site livestreams and writes cams.json (served by GitHub Pages at
// https://siyumapp.github.io/download/cams.json). The Siyum app reads it: what's live shows at the top of
// Live cameras, and a place that goes live sends a notification. Runs every 30 minutes (.github/workflows/cams.yml).
// Only official channels and pages; Jewish sources only.
import fs from "node:fs";
import { execFileSync } from "node:child_process";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
// YouTube channels that stream on occasions (events, tefillot). "live" only while actually on the air.
const CHANNELS = [
  { id: "uman-tziyun", channel: "UCQ5VJoShi_gmj1C0YsN87rQ", he: "ציון רבי נחמן · אומן", en: "Rebbe Nachman's tziyun, Uman" },
  { id: "machpela", channel: "UCD87lUSNeHrJ6gme2ujH87w", he: "מערת המכפלה", en: "Me'arat HaMachpela" },
  { id: "770-events", channel: "UCxtw7Wsb6Dn1FEybL-WC1Gg", he: "770 · אירועים", en: "770" },
];
// Pages that put a player on the page for an event; a new player link counts as a new event
const PAGES = [
  { id: "meron", page: "https://harashbi.org.il/live", he: "ציון רשב״י · מירון", en: "Kever Rashbi, Meron",
    match: /<iframe[^>]+src="(https:\/\/[^"]*(?:koshernet\.live|youtube\.com\/embed|player\.vimeo\.com)[^"]*)"/i },
];

const curl = (url, extra = []) => execFileSync("curl", ["-sL", "--max-time", "25", "-A", UA, ...extra, url], { encoding: "utf8", maxBuffer: 64 << 20 });
const old = (() => { try { return JSON.parse(fs.readFileSync("cams.json", "utf8")); } catch (e) { return {}; } })();
const now = new Date().toISOString();
const out = { updated: now, live: {}, links: { ...(old.links || {}) } };
let errors = 0;

for (const c of CHANNELS) {
  try {
    const h = curl(`https://www.youtube.com/channel/${c.channel}/live`, ["-H", "Accept-Language: en-US", "-b", "CONSENT=YES+1; SOCS=CAI"]);
    const vid = (/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/.exec(h) || [])[1];
    const live = !!vid && !h.includes('"isUpcoming":true') && (h.includes('"isLiveNow":true') || h.includes('"isLiveDvrEnabled":true') || h.includes("watching now"));
    const title = ((/<meta name="title" content="([^"]*)"/.exec(h) || [])[1] || "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'");
    if (!h.includes("ytInitialPlayerResponse") && !vid) { errors++; console.log(`${c.id}: YouTube didn't answer normally`); continue; }
    console.log(`${c.id}: ${live ? "LIVE " + vid : "not live"} ${title}`);
    if (live) {
      const before = (old.live || {})[c.id];
      out.live[c.id] = { he: c.he, en: c.en, title, video: vid, since: before && before.video === vid ? before.since : now };
    }
  } catch (e) { errors++; console.log(`${c.id}: ${e.message}`); }
}
for (const p of PAGES) {
  try {
    const m = p.match.exec(curl(p.page));
    if (!m) { console.log(`${p.id}: no player on the page`); continue; }
    const url = m[1].replace(/&amp;/g, "&");
    const prev = (old.links || {})[p.id];
    // a new link is a new event: it counts as live for a day after it appears (the first link seen is not news)
    const since = prev ? (prev.url === url ? prev.since : now) : "2000-01-01T00:00:00.000Z";
    out.links[p.id] = { url, since };
    if (Date.now() - Date.parse(since) < 864e5) out.live[p.id] = { he: p.he, en: p.en, title: "", url, since };
    console.log(`${p.id}: ${url}${out.live[p.id] ? " (new)" : ""}`);
  } catch (e) { errors++; console.log(`${p.id}: ${e.message}`); }
}
fs.writeFileSync("cams.json", JSON.stringify(out, null, 1) + "\n");
if (errors === CHANNELS.length + PAGES.length) process.exit(1); // GitHub emails the owner if nothing could be read
