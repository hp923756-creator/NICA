import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { requireAdmin } from "../lib/admin-auth.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const formats = ["Test", "ODI", "T20I"];
const roles = ["Batsman", "Bowler", "All-rounder", "Wicketkeeper"];
const numericFields = [
  "matches", "innings", "runs", "highest_score", "batting_average",
  "strike_rate", "hundreds", "fifties", "fours", "sixes", "bowling_matches", "bowling_innings", "wickets",
  "bowling_average", "economy_rate", "bowling_strike_rate", "five_wicket_hauls",
  "ten_wicket_hauls", "catches", "stumpings", "run_outs"
];
const countFields = new Set([
  "matches", "innings", "runs", "highest_score", "hundreds", "fifties",
  "fours", "sixes", "bowling_matches", "bowling_innings", "wickets",
  "five_wicket_hauls", "ten_wicket_hauls", "catches", "stumpings", "run_outs"
]);

function slug(name) {
  return String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

function readData(name) {
  const candidates = [
    path.join(process.cwd(), "data", `${name}.json`),
    path.join(root, "..", "data", `${name}.json`)
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  }
  throw new Error(`Could not read ${name}.json`);
}

function requireSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server configuration is missing");
  return { url: url.replace(/\/$/, ""), key };
}

async function sb(table, query = "", options = {}) {
  const { url, key } = requireSupabase();
  const response = await fetch(`${url}/rest/v1/${table}${query ? `?${query}` : ""}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await response.text();
  let data;
  try { data = body ? JSON.parse(body) : []; } catch { data = body; }
  if (!response.ok) {
    throw new Error(typeof data === "string" ? data : data.message || JSON.stringify(data));
  }
  return data;
}

function emptyStats() {
  return Object.fromEntries(numericFields.map(field => [field, 0]));
}

function legacyStats(record = {}) {
  return {
    ...emptyStats(),
    matches: Number(record.matches || 0),
    innings: Number(record.innings || 0),
    runs: Number(record.runs || 0),
    highest_score: Number.parseInt(record.high_score ?? record.highest ?? 0, 10) || 0,
    batting_average: Number(record.average || 0),
    strike_rate: Number(record.strike_rate || 0),
    hundreds: Number(record.hundreds || 0),
    fifties: Number(record.fifties ?? record.fifty_plus ?? 0),
    fours: Number(record.fours || 0),
    sixes: Number(record.sixes || 0),
    wickets: Number(record.wickets || 0),
    bowling_average: Number(record.bowling_average || 0),
    economy_rate: Number(record.economy || record.economy_rate || 0),
    five_wicket_hauls: Number(record.five_wicket_hauls || 0),
    ten_wicket_hauls: Number(record.ten_wicket_hauls || 0),
    catches: Number(record.catches || 0),
    stumpings: Number(record.stumpings || 0),
    run_outs: Number(record.runouts ?? record.run_outs ?? 0),
    best_bowling: String(record.best_bowling || "—")
  };
}

function legacyPlayers() {
  const careers = readData("career_records");
  const stats = readData("players_format");
  const players = new Map();
  for (const career of careers) {
    const id = slug(career.name);
    if (!id) continue;
    players.set(id, {
      id,
      name: String(career.name || ""),
      image: "",
      team: String(career.short_team || career.team || ""),
      role: "Batsman",
      country: "India",
      records: Object.fromEntries(formats.map(format => [format, emptyStats()])),
      manual_formats: [],
      created_at: null,
      updated_at: null
    });
  }
  for (const entry of stats) {
    const id = slug(entry.name);
    const format = String(entry.format || "").toUpperCase().includes("T20")
      ? "T20I"
      : String(entry.format || "").toUpperCase().includes("ODI") ? "ODI" : "Test";
    let player = players.get(id);
    if (!player) {
      player = {
        id,
        name: String(entry.name || ""),
        image: "",
        team: String(entry.short_team || entry.team || ""),
        role: "Batsman",
        country: "India",
        records: Object.fromEntries(formats.map(format => [format, emptyStats()])),
        manual_formats: [],
        created_at: null,
        updated_at: null
      };
      players.set(id, player);
    }
    player.records[format] = legacyStats(entry);
    player.team ||= String(entry.short_team || entry.team || "");
    const role = String(entry.role || "").toLowerCase();
    if (role.includes("keeper")) player.role = "Wicketkeeper";
    else if (role.includes("all-round") || role.includes("all round")) player.role = "All-rounder";
    else if (role.includes("bowler")) player.role = "Bowler";
  }
  for (const career of careers) {
    const player = players.get(slug(career.name));
    if (!player) continue;
    player.team ||= String(career.team || "");
    const role = String(career.role || "").toLowerCase();
    if (role.includes("keeper")) player.role = "Wicketkeeper";
    else if (role.includes("all-round") || role.includes("all round")) player.role = "All-rounder";
    else if (role.includes("bowler")) player.role = "Bowler";
  }
  return [...players.values()];
}

function validatePlayer(body) {
  const name = String(body?.name || "").trim();
  const team = String(body?.team || "").trim();
  const role = String(body?.role || "");
  const country = String(body?.country || "").trim();
  const image = String(body?.image || "").trim();
  if (!name || name.length > 100) throw new Error("Player name is required and must be at most 100 characters");
  if (!team || team.length > 100) throw new Error("Team is required and must be at most 100 characters");
  if (!roles.includes(role)) throw new Error("Select a valid player role");
  if (country.length > 80) throw new Error("Country must be at most 80 characters");
  if (image.length > 500 || (image && !/^https:\/\/[^\s]+$/i.test(image) && !/^\/(?!\/)[^\s]*$/.test(image))) {
    throw new Error("Player image must be an HTTPS URL or a site-relative path");
  }
  const id = body.id ? String(body.id) : slug(name);
  if (!/^[a-z0-9-]{1,100}$/.test(id)) throw new Error("Invalid player ID");
  return { id, name, image, team, role, country: country || "India", is_deleted: false };
}

function validateStats(value) {
  const result = emptyStats();
  for (const field of numericFields) {
    const number = Number(value?.[field] ?? 0);
    if (!Number.isFinite(number) || number < 0 || number > 1_000_000_000 ||
      (countFields.has(field) && !Number.isInteger(number))) {
      throw new Error(`${field} must be a non-negative number`);
    }
    result[field] = number;
  }
  result.best_bowling = String(value?.best_bowling || "—").trim().slice(0, 30) || "—";
  return result;
}

async function bootstrap() {
  const baseline = legacyPlayers();
  const storedPlayers = await sb("players", "select=id");
  const playerIds = new Set(storedPlayers.map(row => row.id));
  for (let offset = 0; offset < baseline.length; offset += 100) {
    const batch = baseline.slice(offset, offset + 100)
      .filter(player => !playerIds.has(player.id))
      .map(({ id, name, image, team, role, country }) => ({ id, name, image, team, role, country }));
    if (batch.length) {
      await sb("players", "", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
        body: JSON.stringify(batch)
      });
    }
  }
  return { initialized: baseline.length };
}

async function getPlayers() {
  const [baseline, storedPlayers, storedRecords] = await Promise.all([
    Promise.resolve(legacyPlayers()),
    sb("players", "select=*"),
    sb("player_format_records", "select=player_id,format,stats,updated_at")
  ]);
  const players = new Map(baseline.map(player => [player.id, player]));
  for (const row of storedPlayers) {
    if (row.is_deleted) {
      players.delete(row.id);
      continue;
    }
    const current = players.get(row.id) || {
      id: row.id,
      records: Object.fromEntries(formats.map(format => [format, emptyStats()])),
      manual_formats: []
    };
    players.set(row.id, { ...current, ...row });
  }
  for (const row of storedRecords) {
    const player = players.get(row.player_id);
    if (player && formats.includes(row.format)) {
      player.records[row.format] = { ...emptyStats(), ...row.stats };
      player.manual_formats ||= [];
      player.manual_formats.push(row.format);
      player.updated_at = row.updated_at || player.updated_at;
    }
  }
  return [...players.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") return res.status(200).json(await getPlayers());
    if (req.method !== "POST" && req.method !== "DELETE") {
      res.setHeader("Allow", "GET, POST, DELETE");
      return res.status(405).json({ error: "Method not allowed" });
    }
    if (!requireAdmin(req, res)) return;

    if (req.method === "POST" && req.body?.action === "bootstrap") {
      return res.status(200).json(await bootstrap());
    }

    if (req.method === "DELETE") {
      const id = String(req.query?.id || "");
      if (!/^[a-z0-9-]{1,100}$/.test(id)) return res.status(400).json({ error: "Valid player ID is required" });
      await sb("player_rankings", `player_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      await sb("player_format_records", `player_id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
      await sb("players", `id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ is_deleted: true })
      });
      return res.status(200).json({ ok: true });
    }

    const player = validatePlayer(req.body?.player);
    if (!req.body?.player?.id) {
      const duplicate = await sb("players", `select=id&id=eq.${encodeURIComponent(player.id)}`);
      if (duplicate.length) throw new Error("A player with this name already exists");
    }
    const records = req.body?.records;
    if (!records || typeof records !== "object" || !Object.keys(records).length) throw new Error("At least one format record is required");
    const rows = Object.entries(records).map(([format, value]) => {
      if (!formats.includes(format) || !value || typeof value !== "object") {
        throw new Error("Invalid format statistics");
      }
      return { player_id: player.id, format, stats: validateStats(value) };
    });
    await sb("players", "", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(player)
    });
    await sb("player_format_records", "on_conflict=player_id,format", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(rows)
    });
    return res.status(200).json({ ok: true, player_id: player.id });
  } catch (error) {
    console.error("players API error:", error);
    return res.status(400).json({ error: error.message || "Player request failed" });
  }
}
