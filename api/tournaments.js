import { requireAdmin } from "../lib/admin-auth.js";
import { calculateMatchStats, matchIsCompleted } from "./stats.js";

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase server configuration is missing");
  return { url: url.replace(/\/$/, ""), key };
}

async function sb(path, options = {}) {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/${path}`, {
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

function formatName(value) {
  const format = String(value || "").toUpperCase();
  if (format.includes("T20")) return "T20I";
  if (format.includes("ODI")) return "ODI";
  return "Test";
}

function validTournamentId(value) {
  return /^[a-z0-9-]{1,100}$/i.test(String(value || ""));
}

function deriveResult(match) {
  const deliveries = Array.isArray(match.deliveries) ? match.deliveries : [];
  const innings = {};
  for (const delivery of deliveries) {
    const inningsNumber = Number(delivery.innings || 1);
    innings[inningsNumber] ||= { runs: 0, wickets: 0 };
    innings[inningsNumber].runs +=
      Number(delivery.total_runs ?? (
        Number(delivery.runs_off_bat ?? delivery.runs ?? 0) +
        Number(delivery.extra_runs || 0)
      ));
    innings[inningsNumber].wickets += Number(delivery.wicket || 0);
  }
  const numbers = Object.keys(innings).map(Number).sort((a, b) => a - b);
  if (numbers.length < 2) return { type: "NR" };
  const first = innings[numbers[0]].runs;
  const second = innings[numbers[1]].runs;
  if (first === second) return { type: "TIE" };
  return {
    type: "WIN",
    winner: second > first
      ? (String(match.batting_second || match.team_b || "")).trim()
      : (String(match.batting_first || match.team_a || "")).trim()
  };
}

function legalBalls(deliveries) {
  return deliveries.filter(delivery => {
    if (typeof delivery.legal_delivery === "boolean") return delivery.legal_delivery;
    const extra = String(delivery.extra_type || "").toLowerCase();
    return !["wide", "wides", "no-ball", "noball", "no ball", "nb"].includes(extra);
  }).length;
}

function teamStats(matches) {
  const rows = {};
  for (const match of matches) {
    const teamA = String(match.team_a || "").trim();
    const teamB = String(match.team_b || "").trim();
    if (!teamA || !teamB) continue;
    rows[teamA] ||= { team_id: teamA, matches: 0, wins: 0, losses: 0, ties: 0, no_results: 0, points: 0, runs_scored: 0, overs_faced: 0, runs_conceded: 0, overs_bowled: 0 };
    rows[teamB] ||= { team_id: teamB, matches: 0, wins: 0, losses: 0, ties: 0, no_results: 0, points: 0, runs_scored: 0, overs_faced: 0, runs_conceded: 0, overs_bowled: 0 };
    rows[teamA].matches += 1;
    rows[teamB].matches += 1;
    const result = deriveResult(match);
    if (result.type === "WIN") {
      const loser = result.winner === teamA ? teamB : teamA;
      rows[result.winner].wins += 1;
      rows[result.winner].points += 2;
      rows[loser].losses += 1;
    } else if (result.type === "TIE") {
      rows[teamA].ties += 1;
      rows[teamB].ties += 1;
      rows[teamA].points += 1;
      rows[teamB].points += 1;
    } else {
      rows[teamA].no_results += 1;
      rows[teamB].no_results += 1;
      rows[teamA].points += 1;
      rows[teamB].points += 1;
    }
    const deliveries = Array.isArray(match.deliveries) ? match.deliveries : [];
    const first = deliveries.filter(d => Number(d.innings || 1) === 1);
    const second = deliveries.filter(d => Number(d.innings || 1) === 2);
    const firstTeam = String(match.batting_first || first[0]?.batsman_team || teamA).trim();
    const secondTeam = firstTeam === teamA ? teamB : teamA;
    const firstRuns = first.reduce((sum, d) => sum + Number(d.total_runs ?? (Number(d.runs_off_bat ?? d.runs ?? 0) + Number(d.extra_runs || 0))), 0);
    const secondRuns = second.reduce((sum, d) => sum + Number(d.total_runs ?? (Number(d.runs_off_bat ?? d.runs ?? 0) + Number(d.extra_runs || 0))), 0);
    rows[firstTeam].runs_scored += firstRuns;
    rows[firstTeam].overs_faced += legalBalls(first) / 6;
    rows[firstTeam].runs_conceded += secondRuns;
    rows[firstTeam].overs_bowled += legalBalls(second) / 6;
    rows[secondTeam].runs_scored += secondRuns;
    rows[secondTeam].overs_faced += legalBalls(second) / 6;
    rows[secondTeam].runs_conceded += firstRuns;
    rows[secondTeam].overs_bowled += legalBalls(first) / 6;
  }
  return Object.values(rows).map(row => ({
    ...row,
    net_run_rate:
      row.overs_faced && row.overs_bowled
        ? Number((
            row.runs_scored / row.overs_faced -
            row.runs_conceded / row.overs_bowled
          ).toFixed(4))
        : 0
  })).sort((a, b) => b.points - a.points || b.net_run_rate - a.net_run_rate || a.team_id.localeCompare(b.team_id));
}

function playerStats(matches, players) {
  const byName = new Map(players.map(player => [String(player.name || "").trim(), player]));
  const rows = {};
  for (const match of matches) {
    const stats = calculateMatchStats(match);
    const format = formatName(match.format);
    for (const [name, value] of Object.entries(stats.perPlayer)) {
      const player = byName.get(name);
      if (!player) continue;
      const key = `${player.id}:${format}`;
      rows[key] ||= { player_id: player.id, format, stats: { matches: 0, innings: 0, runs: 0, balls: 0, highest_score: 0, hundreds: 0, fifties: 0, fours: 0, sixes: 0, wickets: 0, catches: 0, stumpings: 0, run_outs: 0 } };
      const row = rows[key].stats;
      row.matches += 1;
      row.innings += value.innings;
      row.runs += value.runs;
      row.balls += value.balls;
      row.highest_score = Math.max(row.highest_score, value.highest);
      row.hundreds += value.hundreds;
      row.fifties += value.fifties;
      row.fours += value.fours;
      row.sixes += value.sixes;
    }
    for (const [name, value] of Object.entries(stats.bowlers)) {
      const player = byName.get(name);
      if (!player) continue;
      const key = `${player.id}:${format}`;
      rows[key] ||= { player_id: player.id, format, stats: { matches: 0, innings: 0, runs: 0, balls: 0, highest_score: 0, hundreds: 0, fifties: 0, fours: 0, sixes: 0, wickets: 0, catches: 0, stumpings: 0, run_outs: 0 } };
      rows[key].stats.wickets += value.wickets;
    }
    for (const [name, value] of Object.entries(stats.fielders)) {
      const player = byName.get(name);
      if (!player) continue;
      const key = `${player.id}:${format}`;
      rows[key] ||= { player_id: player.id, format, stats: { matches: 0, innings: 0, runs: 0, balls: 0, highest_score: 0, hundreds: 0, fifties: 0, fours: 0, sixes: 0, wickets: 0, catches: 0, stumpings: 0, run_outs: 0 } };
      rows[key].stats.catches += value.catches || 0;
      rows[key].stats.stumpings += value.stumpings || 0;
      rows[key].stats.run_outs += value.runouts || 0;
    }
  }
  return Object.values(rows);
}

function rankingRows(playerRows) {
  const byPlayer = new Map();
  for (const row of playerRows) {
    const current = byPlayer.get(row.player_id) || { player_id: row.player_id, runs: 0, wickets: 0, average: 0, strike_rate: 0, bowling_average: 0, economy_rate: 0 };
    const stats = row.stats || {};
    current.runs += Number(stats.runs || 0);
    current.wickets += Number(stats.wickets || 0);
    current.average += Number(stats.batting_average || 0);
    current.strike_rate += Number(stats.strike_rate || 0);
    current.bowling_average += Number(stats.bowling_average || 0);
    current.economy_rate += Number(stats.economy_rate || 0);
    byPlayer.set(row.player_id, current);
  }
  const players = [...byPlayer.values()];
  const create = (category, sort, rating) => [...players]
    .sort(sort)
    .slice(0, 100)
    .map((player, index) => ({
      category,
      player_id: player.player_id,
      position: index + 1,
      rating_points: rating(player),
      stats: player
    }));
  return [
    ...create("batting", (a, b) => b.runs - a.runs || b.average - a.average, player => player.runs),
    ...create("bowling", (a, b) => b.wickets - a.wickets || a.bowling_average - b.bowling_average, player => player.wickets),
    ...create("all-rounder", (a, b) => (b.runs + b.wickets) - (a.runs + a.wickets), player => player.runs + player.wickets)
  ];
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const [tournaments, teamStats, playerStats, rankings, players] = await Promise.all([
        sb("tournaments?select=*"),
        sb("tournament_team_stats?select=*"),
        sb("tournament_player_stats?select=*"),
        sb("tournament_rankings?select=*"),
        sb("players?select=id,name,team,is_deleted")
      ]);
      const playerMap = new Map(
        players
          .filter(player => !player.is_deleted)
          .map(player => [player.id, player])
      );
      return res.status(200).json({
        tournaments,
        team_stats: teamStats,
        player_stats: playerStats,
        rankings: rankings.map(row => ({
          ...row,
          player: playerMap.get(row.player_id) || null
        }))
      });
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed" });
    }
    if (!requireAdmin(req, res)) return;

    const tournamentId = String(req.body?.tournament_id || "");
    if (!validTournamentId(tournamentId)) throw new Error("Valid tournament ID is required");
    if (req.body?.action === "reset") {
      const result = await sb("rpc/reset_tournament", {
        method: "POST",
        body: JSON.stringify({
          p_tournament_id: tournamentId,
          p_admin_id: process.env.ADMIN_ACTOR_ID || "admin-session"
        })
      });
      if (!result?.ok) throw new Error(result?.error || "Tournament reset failed");
      return res.status(200).json(result);
    }
    if (req.body?.action === "rebuild") {
      const rows = await sb(`matches?select=match_json,status&order=created_at.asc&tournament_id=eq.${encodeURIComponent(tournamentId)}`);
      const matches = rows
        .filter(row => matchIsCompleted(row))
        .map(row => row.match_json)
        .filter(Boolean);
      const players = await sb("players?select=id,name,is_deleted");
      const teamRows = teamStats(matches);
      const playerRows = playerStats(matches, players.filter(player => !player.is_deleted));
      const rankings = rankingRows(playerRows);
      const replaced = await sb("rpc/replace_tournament_stats", {
        method: "POST",
        body: JSON.stringify({
          p_tournament_id: tournamentId,
          p_team_stats: teamRows,
          p_player_stats: playerRows,
          p_rankings: rankings
        })
      });
      if (!replaced?.ok) throw new Error(replaced?.error || "Tournament rebuild failed");
      return res.status(200).json(replaced);
    }
    throw new Error("Unknown tournament action");
  } catch (error) {
    console.error("tournaments API error:", error);
    return res.status(400).json({ error: error.message || "Tournament request failed" });
  }
}
