import { requireAdmin } from "../lib/admin-auth.js";

const formats = ["Test", "ODI", "T20I"];
const categories = ["batting", "bowling", "all-rounder"];
const fields = {
  batting: ["matches", "runs", "average", "strike_rate"],
  bowling: ["matches", "wickets", "bowling_average", "economy_rate"],
  "all-rounder": ["batting_average", "bowling_average", "runs", "wickets"]
};
const countFields = new Set(["matches", "runs", "wickets"]);

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server configuration is missing");
  return { url: url.replace(/\/$/, ""), key };
}

async function sb(table, query = "", options = {}) {
  const { url, key } = config();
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
  if (!response.ok) throw new Error(typeof data === "string" ? data : data.message || JSON.stringify(data));
  return data;
}

function validateGroup(format, category) {
  if (!formats.includes(format) || !categories.includes(category)) {
    throw new Error("Select a valid format and ranking category");
  }
}

async function reorder(format, category, orderedRows) {
  for (let index = 0; index < orderedRows.length; index += 1) {
    await sb("player_rankings", `id=eq.${encodeURIComponent(orderedRows[index].id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ position: 1000000 + index })
    });
  }
  for (let index = 0; index < orderedRows.length; index += 1) {
    await sb("player_rankings", `id=eq.${encodeURIComponent(orderedRows[index].id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ position: index + 1 })
    });
  }
}

function validateStatData(category, value) {
  const result = {};
  for (const field of fields[category]) {
    const number = Number(value?.[field] ?? 0);
    if (!Number.isFinite(number) || number < 0 || number > 1_000_000_000 ||
      (countFields.has(field) && !Number.isInteger(number))) {
      throw new Error(`${field} must be a non-negative number`);
    }
    result[field] = number;
  }
  return result;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const [rows, players] = await Promise.all([
        sb("player_rankings", "select=*&order=format.asc,category.asc,position.asc"),
        sb("players", "select=id,name,team,image,is_deleted")
      ]);
      const byId = new Map(players.filter(player => !player.is_deleted).map(player => [player.id, player]));
      const visible = rows.filter(row => byId.has(row.player_id)).map(row => ({
        ...row,
        player: byId.get(row.player_id)
      }));
      const updated = visible.reduce((latest, row) =>
        !latest || row.updated_at > latest ? row.updated_at : latest, "");
      return res.status(200).json({ rankings: visible, updated_at: updated || null });
    }

    if (req.method !== "POST" && req.method !== "DELETE") {
      res.setHeader("Allow", "GET, POST, DELETE");
      return res.status(405).json({ error: "Method not allowed" });
    }
    if (!requireAdmin(req, res)) return;

    const format = String(req.body?.format || req.query?.format || "");
    const category = String(req.body?.category || req.query?.category || "");
    validateGroup(format, category);

    if (req.method === "DELETE") {
      const playerId = String(req.query?.player_id || "");
      if (!/^[a-z0-9-]{1,100}$/.test(playerId)) throw new Error("Valid player ID is required");
      await sb("player_rankings", `format=eq.${format}&category=eq.${category}&player_id=eq.${encodeURIComponent(playerId)}`, {
        method: "DELETE"
      });
      const remaining = await sb("player_rankings", `select=id&format=eq.${format}&category=eq.${category}&order=position.asc`);
      await reorder(format, category, remaining);
      return res.status(200).json({ ok: true });
    }

    if (req.body?.action === "sort") {
      const sorted = await sb(
        "player_rankings",
        `select=id&format=eq.${format}&category=eq.${category}&order=rating_points.desc,player_id.asc`
      );
      await reorder(format, category, sorted);
      return res.status(200).json({ ok: true });
    }

    const playerId = String(req.body?.player_id || "");
    if (!/^[a-z0-9-]{1,100}$/.test(playerId)) throw new Error("Select a valid player");
    const players = await sb("players", `select=id,is_deleted&id=eq.${encodeURIComponent(playerId)}`);
    if (!players.length || players[0].is_deleted) throw new Error("Player is unavailable");
    const rating = Number(req.body?.rating_points);
    const position = Number(req.body?.position);
    if (!Number.isFinite(rating) || rating < 0 || rating > 1_000_000_000) throw new Error("Rating points must be non-negative");
    if (!Number.isInteger(position) || position < 1 || position > 10000) throw new Error("Position must be a positive whole number");
    const stats = validateStatData(category, req.body?.stats);
    const row = {
      format,
      category,
      player_id: playerId,
      position: 1000000,
      rating_points: rating,
      ...stats
    };
    const existingEntries = await sb(
      "player_rankings",
      `select=id,player_id,position,rating_points&format=eq.${format}&category=eq.${category}&order=position.asc`
    );
    const maxPosition = existingEntries.reduce((max, entry) => Math.max(max, Number(entry.position)), 0);
    row.position = maxPosition + 1000000 + 1;
    const saved = await sb("player_rankings", "on_conflict=format,category,player_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(row)
    });
    const entries = await sb(
      "player_rankings",
      `select=id,player_id,position,rating_points&format=eq.${format}&category=eq.${category}&order=position.asc`
    );
    if (req.body?.manual_position === true) {
      const ordered = entries.filter(entry => entry.player_id !== playerId);
      ordered.splice(Math.min(position - 1, ordered.length), 0, entries.find(entry => entry.player_id === playerId));
      await reorder(format, category, ordered);
    } else {
      const sorted = [...entries].sort((a, b) =>
        Number(b.rating_points) - Number(a.rating_points) || a.player_id.localeCompare(b.player_id)
      );
      await reorder(format, category, sorted);
    }
    return res.status(200).json(saved?.[0] || { ok: true });
  } catch (error) {
    console.error("rankings API error:", error);
    const status = /duplicate key|unique constraint/i.test(error.message) ? 409 : 400;
    return res.status(status).json({ error: error.message || "Ranking request failed" });
  }
}
