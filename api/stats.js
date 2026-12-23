/*
  NICT /api/stats
  ------------------------------------------------------------
  Rebuilds statistics from the shared match table on every request.

  This avoids the previous bug where each refresh/request added the
  same match to career totals again.

  The endpoint does NOT write JSON files on Vercel.
  It returns a fresh calculated snapshot.
*/

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SB_URL =
  process.env.SUPABASE_URL;

const SB_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY;

function readJSON(
  name,
  fallback = []
) {
  const candidates = [
    path.join(process.cwd(), "data", `${name}.json`),
    path.join(__dirname, "..", "data", `${name}.json`),
    path.join(process.cwd(), "NICT-main", "data", `${name}.json`)
  ];

  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(
          fs.readFileSync(file, "utf8")
        );
      }
    } catch (error) {
      console.warn(`stats: failed reading ${file}`, error);
    }
  }

  console.warn(`stats: ${name}.json not found in`, candidates);
  return fallback;
}

async function getMatches() {
  if (!SB_URL || !SB_KEY) {
    console.warn("stats: Supabase not configured, using baseline JSON only");
    return [];
  }

  try {
    const response =
      await fetch(
        `${SB_URL}/rest/v1/matches?select=id,match_json,status,started_at,created_at&order=created_at.asc`,
        {
          headers: {
            apikey: SB_KEY,
            Authorization:
              `Bearer ${SB_KEY}`
          }
        }
      );

    if (!response.ok) {
      throw new Error(
        await response.text()
      );
    }

    return response.json();
  } catch (error) {
    console.warn("stats: could not load matches, using baseline JSON only", error);
    return [];
  }
}

function st(v) {
  return String(v ?? "").trim();
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fmt(v) {
  const s =
    st(v).toUpperCase();

  if (s.includes("T20")) return "T20";
  if (s.includes("ODI")) return "ODI";
  return "Test";
}

function team(v) {
  return st(v).toUpperCase();
}

function legal(d) {
  if (typeof d.legal_delivery === "boolean") {
    return d.legal_delivery;
  }

  if (typeof d.legal === "boolean") {
    return d.legal;
  }

  const e =
    st(d.extra_type).toLowerCase();

  return ![
    "wide",
    "wides",
    "w",
    "no-ball",
    "noball",
    "no ball",
    "nb"
  ].includes(e);
}

function isWide(d) {
  const e =
    st(d.extra_type).toLowerCase();
  const parts =
    d.extras && typeof d.extras === "object"
      ? d.extras
      : null;

  return [
    "wide",
    "wides",
    "w"
  ].includes(e) ||
    Number(parts?.wides || 0) > 0;
}

function isNoBall(d) {
  const e =
    st(d.extra_type).toLowerCase();
  const parts =
    d.extras && typeof d.extras === "object"
      ? d.extras
      : null;

  return [
    "no-ball",
    "noball",
    "no ball",
    "nb"
  ].includes(e) ||
    Number(parts?.no_balls || parts?.no_ball || parts?.noballs || 0) > 0;
}

function offBat(d) {
  return num(
    d.runs_off_bat ??
    d.runs ??
    d.batter_runs
  );
}

function extras(d) {
  const x =
    d.extras || {};

  return {
    wides: num(
      x.wides ??
      x.wide ??
      (
        isWide(d)
          ? d.extra_runs
          : 0
      )
    ),
    no_balls: num(
      x.no_balls ??
      x.no_ball ??
      (
        isNoBall(d)
          ? d.extra_runs
          : 0
      )
    ),
    byes: num(
      x.byes ??
      x.bye
    ),
    leg_byes: num(
      x.leg_byes ??
      x.leg_bye
    ),
    penalty: num(
      x.penalty
    )
  };
}

function bowlerConceded(d) {
  return (
    offBat(d) +
    extras(d).wides +
    extras(d).no_balls
  );
}

function deliveryTotal(d) {
  if (
    d.total_runs !== undefined
  ) {
    return num(
      d.total_runs
    );
  }

  return (
    offBat(d) +
    num(d.extra_runs)
  );
}

function wicketBowlerCredit(d) {
  if (!num(d.wicket)) {
    return false;
  }

  const type =
    st(
      d.wicket_type ||
      d.dismissal_type ||
      d.dismissal
    )
      .toLowerCase()
      .replace(/[\s_-]+/g, "");

  return !(
    type.includes("runout") ||
    type.includes("retired") ||
    type.includes("obstruct") ||
    type.includes("timedout") ||
    type.includes("hittheballtwice")
  );
}

function wicketType(d) {
  return st(
    d.wicket_type ||
    d.dismissal_type ||
    d.dismissal
  )
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

function wicketAllowedOnFreeHit(d) {
  return [
    "runout",
    "obstructingthefield",
    "hittheballtwice"
  ].includes(wicketType(d));
}

function wicketCountsForTeam(d) {
  return wicketType(d) !== "retiredhurt";
}

function resolveDismissedPlayer(d, striker) {
  const explicit =
    st(
      d.dismissed_player ||
      d.run_out_batter
    );

  if (explicit) return explicit;
  if (wicketType(d) !== "runout") return striker;

  const end =
    st(
      d.dismissed_end ||
      d.run_out_end ||
      d.wicket_end
    )
      .toLowerCase()
      .replace(/[\s_-]+/g, "");

  if (["striker", "batter", "batting"].includes(end)) return striker;
  if (["nonstriker", "nonbatter"].includes(end)) return st(d.non_striker);
  return "";
}

function betterBowlingFigure(existing, wickets, runs) {
  const match =
    st(existing).match(/^(\d+)\/(\d+)/);
  if (!match) return `${wickets}/${runs}`;
  const existingWickets =
    Number(match[1]);
  const existingRuns =
    Number(match[2]);
  return (
    wickets > existingWickets ||
    (
      wickets === existingWickets &&
      runs < existingRuns
    )
  )
    ? `${wickets}/${runs}`
    : existing;
}

function setBowlingDerivedStats(target, current, baseline = {}) {
  const baselineRuns =
    num(baseline.bowling_runs);
  const baselineBalls =
    num(baseline.bowling_balls);
  const baselineWickets =
    num(baseline.bowling_wickets);
  const hasRawBaseline =
    baselineRuns > 0 &&
    baselineBalls > 0;

  const currentRuns =
    num(current.bowling_runs);
  const currentBalls =
    num(current.bowling_balls);
  const currentWickets =
    num(current.bowling_wickets);

  target.current_bowling_runs =
    currentRuns;
  target.current_bowling_balls =
    currentBalls;
  target.current_bowling_wickets =
    currentWickets;
  target.current_bowling_average =
    currentWickets
      ? +(
          currentRuns /
          currentWickets
        ).toFixed(2)
      : 0;
  target.current_bowling_strike_rate =
    currentWickets &&
    currentBalls
      ? +(
          currentBalls /
          currentWickets
        ).toFixed(2)
      : 0;
  target.current_bowling_economy =
    currentBalls
      ? +(
          currentRuns /
          (
            currentBalls /
            6
          )
        ).toFixed(2)
      : 0;

  if (hasRawBaseline) {
    const combinedRuns =
      baselineRuns +
      currentRuns;
    const combinedBalls =
      baselineBalls +
      currentBalls;
    const combinedWickets =
      baselineWickets +
      currentWickets;
    target.bowling_average =
      combinedWickets
        ? +(
            combinedRuns /
            combinedWickets
          ).toFixed(2)
        : 0;
    target.bowling_strike_rate =
      combinedWickets
        ? +(
            combinedBalls /
            combinedWickets
          ).toFixed(2)
        : 0;
    target.economy_rate =
      combinedBalls
        ? +(
            combinedRuns /
            (
              combinedBalls /
              6
            )
          ).toFixed(2)
        : 0;
    target.bowling_totals_source =
      "combined-baseline-and-current";
  } else {
    const baselineAverage =
      num(baseline.bowling_average);
    const baselineStrike =
      num(baseline.bowling_strike_rate);
    const baselineEconomy =
      num(
        baseline.economy_rate ??
        baseline.economy
      );

    target.bowling_average =
      baselineAverage ||
      target.current_bowling_average;
    target.bowling_strike_rate =
      baselineStrike ||
      target.current_bowling_strike_rate;
    target.economy_rate =
      baselineEconomy ||
      target.current_bowling_economy;
    target.bowling_totals_source =
      "baseline-preserved";
  }
}

function getDeliveries(m) {
  if (
    Array.isArray(
      m.deliveries
    )
  ) {
    return m.deliveries;
  }

  if (
    Array.isArray(
      m.innings
    )
  ) {
    const result = [];

    m.innings.forEach(
      block => {
        (
          Array.isArray(
            block.deliveries
          )
            ? block.deliveries
            : []
        ).forEach(
          d =>
            result.push({
              ...d,
              innings:
                d.innings ??
                block.innings ??
                block.number ??
                1
            })
        );
      }
    );

    return result;
  }

  return [];
}

export function matchIsCompleted(row) {
  const m =
    row.match_json || {};

  /*
    The statistics engine only consumes a match after
    the scoring system explicitly marks it completed.
    It never guesses completion from elapsed browser time.
  */
  const completed =
    st(
      row.status ||
      m.status ||
      m.audit?.status
    ).toLowerCase() ===
    "completed";

  /*
    A completed match does NOT automatically change player career
    statistics. The admin must explicitly approve player stats from
    the Admin panel.
  */
  const approved =
    m.player_records_enabled === true ||
    m.player_stats_approved === true;

  return completed && approved;
}

function ensurePlayer(
  map,
  name,
  teamName
) {
  if (!name) return null;

  if (!map[name]) {
    map[name] = {
      name,
      short_team:
        teamName || "",
      matches: 0,
      innings: 0,
      not_outs: 0,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      hundreds: 0,
      fifties: 0,
      fifty_plus: 0,
      highest: 0,
      wickets: 0,
      catches: 0
    };
  }

  return map[name];
}

export function calculateMatchStats(
  match
) {
  const deliveries =
    getDeliveries(match);

  const players = {};
  const bowlers = {};
  const fielders = {};

  const inningsPlayers = {};
  const freeHitPending = {};

  const inningsPlayer = (name, innings) => {
    if (!name) return null;
    const key = `${name}|${innings}`;
    inningsPlayers[key] ||= {
      player: name,
      innings,
      runs: 0,
      balls: 0,
      out: false
    };
    return inningsPlayers[key];
  };

  for (
    const d of deliveries
  ) {
    const innings =
      num(
        d.innings,
        1
      );

    const battingTeam =
      team(
        d.batsman_team ||
        (
          innings % 2 === 1
            ? match.batting_first
            : match.batting_second
        )
      );

    const striker =
      st(
        d.batsman ||
        d.striker
      );

    const bowler =
      st(d.bowler);
    const freeHit =
      Boolean(freeHitPending[innings]);
    const validWicket =
      num(d.wicket) > 0 &&
      (!freeHit || wicketAllowedOnFreeHit(d));
    const dismissed =
      validWicket
        ? resolveDismissedPlayer(d, striker)
        : "";

    if (striker) {
      const p =
        ensurePlayer(
          players,
          striker,
          battingTeam
        );

      const ip =
        inningsPlayer(striker, innings);

      ip.runs +=
        offBat(d);

      if (
        legal(d) &&
        !isWide(d) &&
        !isNoBall(d)
      ) {
        ip.balls += 1;
      }

      p.runs +=
        offBat(d);

      p.balls +=
        (
          legal(d) &&
          !isWide(d) &&
          !isNoBall(d)
        )
          ? 1
          : 0;

      if (
        offBat(d) === 4
      ) {
        p.fours += 1;
      }

      if (
        offBat(d) === 6
      ) {
        p.sixes += 1;
      }

    }

    if (
      validWicket &&
      wicketCountsForTeam(d) &&
      dismissed
    ) {
      ensurePlayer(
        players,
        dismissed,
        battingTeam
      );
      const dismissedInnings =
        inningsPlayer(dismissed, innings);
      dismissedInnings.out = true;
    }

    if (bowler) {
      if (!bowlers[bowler]) {
        bowlers[bowler] = {
          name: bowler,
          short_team:
            team(
              d.bowling_team
            ),
          wickets: 0,
          runs: 0,
          legal: 0,
          innings: 0,
          matches: 1,
          inningsMap: {}
        };
      }

      const bowlerInnings =
        bowlers[bowler].inningsMap[innings] ||= {
          wickets: 0,
          runs: 0
        };
      const conceded =
        bowlerConceded(d);
      bowlers[bowler].runs += conceded;
      bowlerInnings.runs += conceded;
      if (legal(d)) bowlers[bowler].legal += 1;

      if (
        validWicket &&
        wicketBowlerCredit(d)
      ) {
        bowlers[bowler]
          .wickets +=
          num(d.wicket);
        bowlerInnings.wickets +=
          num(d.wicket);
      }
    }

    const fielder =
      st(
        d.fielder ||
        d.fielder_1 ||
        d.fielders?.[0]?.name
      );
    const keeper =
      st(
        d.keeper ||
        d.wicketkeeper ||
        d.fielder ||
        d.fielders?.[0]?.name
      );
    const type = wicketType(d);

    if (validWicket && wicketCountsForTeam(d)) {
      if (
        fielder &&
        (
          type.includes("catch") ||
          type.includes("caught") ||
          type === "runout"
        )
      ) {
        fielders[fielder] ||= {
          name: fielder,
          short_team: team(d.bowling_team),
          catches: 0,
          stumpings: 0,
          runouts: 0
        };
        if (type.includes("catch") || type.includes("caught")) {
          fielders[fielder].catches += 1;
        }
        if (type === "runout") fielders[fielder].runouts += 1;
      }

      if (keeper && type === "stumped") {
        fielders[keeper] ||= {
          name: keeper,
          short_team: team(d.bowling_team),
          catches: 0,
          stumpings: 0,
          runouts: 0
        };
        fielders[keeper].stumpings += 1;
      }
    }

    if (isNoBall(d)) {
      freeHitPending[innings] = true;
    } else if (freeHit && !legal(d)) {
      freeHitPending[innings] = true;
    } else {
      freeHitPending[innings] = false;
    }
  }

  const perPlayer =
    {};

  for (
    const ip of
    Object.values(
      inningsPlayers
    )
  ) {
    if (
      !perPlayer[
        ip.player
      ]
    ) {
      perPlayer[
        ip.player
      ] = {
        innings: 0,
        outs: 0,
        runs: 0,
        balls: 0,
        highest: 0,
        hundreds: 0,
        fifties: 0,
        fifty_plus: 0
      };
    }

    const p =
      perPlayer[
        ip.player
      ];

    p.innings += 1;
    p.outs +=
      ip.out ? 1 : 0;
    p.runs +=
      ip.runs;
    p.balls +=
      ip.balls;
    p.highest =
      Math.max(
        p.highest,
        ip.runs
      );

    if (
      ip.runs >= 100
    ) {
      p.hundreds += 1;
    }

    if (
      ip.runs >= 50 &&
      ip.runs < 100
    ) {
      p.fifties += 1;
    }

    if (
      ip.runs >= 50
    ) {
      p.fifty_plus += 1;
    }
  }

  for (
    const [name, p] of
    Object.entries(perPlayer)
  ) {
    p.fours =
      num(players[name]?.fours);
    p.sixes =
      num(players[name]?.sixes);
  }

  for (
    const bowler of
    Object.values(bowlers)
  ) {
    const entries =
      Object.values(
        bowler.inningsMap
      );
    bowler.innings =
      entries.length;
    const best =
      entries.sort(
        (a, b) =>
          b.wickets - a.wickets ||
          a.runs - b.runs
      )[0];
    bowler.bestWickets =
      best?.wickets || 0;
    bowler.bestRuns =
      best?.runs || 0;
    delete bowler.inningsMap;
  }

  return {
    players,
    bowlers,
    fielders,
    perPlayer
  };
}

function applyBatting(
  target,
  source,
  format
) {
  const p =
    target;

  p.matches += 1;
  p.innings +=
    source.innings;
  p.not_outs +=
    Math.max(
      0,
      source.innings -
      source.outs
    );
  p.runs +=
    source.runs;
  p.balls +=
    source.balls;
  p.fours +=
    source.fours;
  p.sixes +=
    source.sixes;
  p.highest =
    Math.max(
      p.highest,
      source.highest
    );
  p.hundreds +=
    source.hundreds;
  p.fifties +=
    source.fifties;
  p.fifty_plus +=
    source.fifty_plus;

  p.average =
    +(
      p.runs /
      Math.max(
        1,
        p.innings -
        p.not_outs
      )
    ).toFixed(2);

  p.strike_rate =
    +(
      p.runs /
      Math.max(
        1,
        p.balls
      ) *
      100
    ).toFixed(2);

  p.format =
    format;
}

export default async function handler(
  req,
  res
) {
  try {
    const rows =
      await getMatches();

    /*
      Start from the repository's existing career data
      as the historical baseline. Each current match is
      applied only once within this calculation.
    */
    const careerBase =
      readJSON(
        "career_records"
      );

    const formatBase =
      readJSON(
        "players_format"
      );

    const battingBase =
      readJSON(
        "batting_rankings"
      );

    const bowlingBase =
      readJSON(
        "bowling_rankings"
      );

    const career =
      Array.isArray(
        careerBase
      )
        ? JSON.parse(
            JSON.stringify(
              careerBase
            )
          )
        : [];

    const formats =
      Array.isArray(
        formatBase
      )
        ? JSON.parse(
            JSON.stringify(
              formatBase
            )
          )
        : [];

    const batting =
      Array.isArray(
        battingBase
      )
        ? JSON.parse(
            JSON.stringify(
              battingBase
            )
          )
        : [];

    const bowling =
      Array.isArray(
        bowlingBase
      )
        ? JSON.parse(
            JSON.stringify(
              bowlingBase
            )
          )
        : [];

    const processed =
      new Set();

    const teamRecords = {};
    const headToHead = {};

    for (
      const row of rows
    ) {
      const match =
        row.match_json ||
        {};

      const matchId =
        st(
          match.match_id ||
          row.id
        );

      if (
        !matchId ||
        processed.has(
          matchId
        ) ||
        !matchIsCompleted(row)
      ) {
        continue;
      }

      processed.add(
        matchId
      );

      const format =
        fmt(
          match.format
        );

      const stats =
        calculateMatchStats(
          match
        );

      /*
        Apply batting records.
      */
      for (
        const [name, x] of
        Object.entries(
          stats.perPlayer
        )
      ) {
        let careerPlayer =
          career.find(
            p =>
              p.name ===
              name
          );

        if (
          !careerPlayer
        ) {
          careerPlayer = {
            name,
            short_team:
              stats.players[
                name
              ]?.short_team ||
              "",
            matches: 0,
            innings: 0,
            not_outs: 0,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            hundreds: 0,
            fifties: 0,
            fifty_plus: 0,
            highest: 0,
            wickets: 0,
            catches: 0
          };

          career.push(
            careerPlayer
          );
        }

        applyBatting(
          careerPlayer,
          x,
          format
        );

        let fp =
          formats.find(
            p =>
              p.name ===
                name &&
              fmt(
                p.format
              ) === format
          );

        if (!fp) {
          fp = {
            name,
            short_team:
              careerPlayer.short_team,
            format,
            matches: 0,
            innings: 0,
            not_outs: 0,
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            hundreds: 0,
            fifties: 0,
            fifty_plus: 0,
            high_score: 0,
            average: 0,
            strike_rate: 0,
            wickets: 0
          };

          formats.push(
            fp
          );
        }

        fp.matches += 1;
        fp.innings +=
          x.innings;
        fp.not_outs +=
          Math.max(
            0,
            x.innings -
            x.outs
          );
        fp.runs +=
          x.runs;
        fp.balls +=
          x.balls;
        fp.fours +=
          x.fours || 0;
        fp.sixes +=
          x.sixes || 0;
        fp.hundreds +=
          x.hundreds;
        fp.fifties +=
          x.fifties;
        fp.fifty_plus +=
          x.fifty_plus;
        fp.high_score =
          Math.max(
            num(
              fp.high_score
            ),
            x.highest
          );

        fp.average =
          +(
            fp.runs /
            Math.max(
              1,
              fp.innings -
              fp.not_outs
            )
          ).toFixed(2);

        fp.strike_rate =
          +(
            fp.runs /
            Math.max(
              1,
              fp.balls
            ) *
            100
          ).toFixed(2);
      }

      /*
        Bowling + fielding.
      */
      for (
        const [name, b] of
        Object.entries(
          stats.bowlers
        )
      ) {
        let careerPlayer =
          career.find(
            p =>
              p.name ===
              name
          );

        if (
          !careerPlayer
        ) {
          careerPlayer = {
            name,
            short_team:
              b.short_team ||
              "",
            matches: 0,
            wickets: 0,
            runs: 0,
            innings: 0,
            not_outs: 0,
            fours: 0,
            sixes: 0,
            hundreds: 0,
            fifties: 0,
            fifty_plus: 0,
            highest: 0,
            catches: 0
          };

          career.push(
            careerPlayer
          );
        }

        const historicalBowling =
          {
            bowling_runs:
              num(
                careerPlayer.historical_bowling_runs ??
                careerPlayer.bowling_runs
              ),
            bowling_balls:
              num(
                careerPlayer.historical_bowling_balls ??
                careerPlayer.bowling_balls
              ),
            bowling_wickets:
              num(
                careerPlayer.historical_bowling_wickets ??
                careerPlayer.wickets
              ),
            bowling_average:
              num(
                careerPlayer.historical_bowling_average ??
                careerPlayer.bowling_average
              ),
            bowling_strike_rate:
              num(
                careerPlayer.historical_bowling_strike_rate ??
                careerPlayer.bowling_strike_rate
              ),
            economy_rate:
              num(
                careerPlayer.historical_bowling_economy ??
                careerPlayer.economy_rate ??
                careerPlayer.economy
              )
          };
        const currentBowling =
          {
            bowling_runs:
              num(
                careerPlayer.current_bowling_runs
              ) +
              b.runs,
            bowling_balls:
              num(
                careerPlayer.current_bowling_balls
              ) +
              b.legal,
            bowling_wickets:
              num(
                careerPlayer.current_bowling_wickets
              ) +
              b.wickets
          };

        careerPlayer.historical_bowling_runs =
          historicalBowling.bowling_runs;
        careerPlayer.historical_bowling_balls =
          historicalBowling.bowling_balls;
        careerPlayer.historical_bowling_wickets =
          historicalBowling.bowling_wickets;
        careerPlayer.historical_bowling_average =
          historicalBowling.bowling_average;
        careerPlayer.historical_bowling_strike_rate =
          historicalBowling.bowling_strike_rate;
        careerPlayer.historical_bowling_economy =
          historicalBowling.economy_rate;
        careerPlayer.current_bowling_runs =
          currentBowling.bowling_runs;
        careerPlayer.current_bowling_balls =
          currentBowling.bowling_balls;
        careerPlayer.current_bowling_wickets =
          currentBowling.bowling_wickets;
        careerPlayer.bowling_runs =
          historicalBowling.bowling_runs +
          currentBowling.bowling_runs;
        careerPlayer.bowling_balls =
          historicalBowling.bowling_balls +
          currentBowling.bowling_balls;
        careerPlayer.wickets =
          historicalBowling.bowling_wickets +
          currentBowling.bowling_wickets;
        setBowlingDerivedStats(
          careerPlayer,
          currentBowling,
          historicalBowling
        );
        if (!stats.players[name]) {
          careerPlayer.matches =
            num(careerPlayer.matches) +
            b.matches;
        }
        careerPlayer.bowling_matches =
          num(careerPlayer.bowling_matches) +
          b.matches;
        careerPlayer.bowling_innings =
          num(careerPlayer.bowling_innings) +
          b.innings;
        careerPlayer.best_bowling =
          betterBowlingFigure(
            careerPlayer.best_bowling,
            b.bestWickets,
            b.bestRuns
          );

        let fp =
          formats.find(
            p =>
              p.name ===
                name &&
              fmt(
                p.format
              ) === format
          );

        if (!fp) {
          fp = {
            name,
            short_team:
              b.short_team ||
              "",
            format,
            matches: 0,
            wickets: 0,
            runs: 0,
            innings: 0,
            not_outs: 0,
            fours: 0,
            sixes: 0,
            hundreds: 0,
            fifties: 0,
            fifty_plus: 0,
            high_score: 0
          };

          formats.push(
            fp
          );
        }

        const historicalFormatBowling =
          {
            bowling_runs:
              num(
                fp.historical_bowling_runs ??
                fp.bowling_runs
              ),
            bowling_balls:
              num(
                fp.historical_bowling_balls ??
                fp.bowling_balls
              ),
            bowling_wickets:
              num(
                fp.historical_bowling_wickets ??
                fp.wickets
              ),
            bowling_average:
              num(
                fp.historical_bowling_average ??
                fp.bowling_average
              ),
            bowling_strike_rate:
              num(
                fp.historical_bowling_strike_rate ??
                fp.bowling_strike_rate
              ),
            economy_rate:
              num(
                fp.historical_bowling_economy ??
                fp.economy_rate ??
                fp.economy
              )
          };
        const currentFormatBowling =
          {
            bowling_runs:
              num(
                fp.current_bowling_runs
              ) +
              b.runs,
            bowling_balls:
              num(
                fp.current_bowling_balls
              ) +
              b.legal,
            bowling_wickets:
              num(
                fp.current_bowling_wickets
              ) +
              b.wickets
          };

        fp.historical_bowling_runs =
          historicalFormatBowling.bowling_runs;
        fp.historical_bowling_balls =
          historicalFormatBowling.bowling_balls;
        fp.historical_bowling_wickets =
          historicalFormatBowling.bowling_wickets;
        fp.historical_bowling_average =
          historicalFormatBowling.bowling_average;
        fp.historical_bowling_strike_rate =
          historicalFormatBowling.bowling_strike_rate;
        fp.historical_bowling_economy =
          historicalFormatBowling.economy_rate;
        fp.current_bowling_runs =
          currentFormatBowling.bowling_runs;
        fp.current_bowling_balls =
          currentFormatBowling.bowling_balls;
        fp.current_bowling_wickets =
          currentFormatBowling.bowling_wickets;
        fp.bowling_runs =
          historicalFormatBowling.bowling_runs +
          currentFormatBowling.bowling_runs;
        fp.bowling_balls =
          historicalFormatBowling.bowling_balls +
          currentFormatBowling.bowling_balls;
        fp.wickets =
          historicalFormatBowling.bowling_wickets +
          currentFormatBowling.bowling_wickets;
        setBowlingDerivedStats(
          fp,
          currentFormatBowling,
          historicalFormatBowling
        );
        if (!stats.players[name]) {
          fp.matches =
            num(fp.matches) +
            b.matches;
        }
        fp.bowling_matches =
          num(fp.bowling_matches) +
          b.matches;
        fp.bowling_innings =
          num(fp.bowling_innings) +
          b.innings;
        fp.best_bowling =
          betterBowlingFigure(
            fp.best_bowling,
            b.bestWickets,
            b.bestRuns
          );
      }

      for (
        const [name, f] of
        Object.entries(
          stats.fielders
        )
      ) {
        let careerPlayer =
          career.find(
            p =>
              p.name ===
              name
          );

        if (!careerPlayer) {
          careerPlayer = {
            name,
            short_team:
              f.short_team ||
              "",
            matches: 0,
            innings: 0,
            not_outs: 0,
            runs: 0,
            fours: 0,
            sixes: 0,
            hundreds: 0,
            fifties: 0,
            fifty_plus: 0,
            highest: 0,
            wickets: 0,
            catches: 0,
            stumpings: 0,
            runouts: 0
          };
          career.push(careerPlayer);
        }

        {
          if (
            !stats.players[name] &&
            !stats.bowlers[name]
          ) {
            careerPlayer.matches =
              num(careerPlayer.matches) +
              1;
          }
          careerPlayer.catches =
            num(
              careerPlayer.catches
            ) +
            f.catches;
          careerPlayer.stumpings =
            num(
              careerPlayer.stumpings
            ) +
            f.stumpings;
          careerPlayer.runouts =
            num(
              careerPlayer.runouts
            ) +
            f.runouts;
        }

        let fp =
          formats.find(
            p =>
              p.name ===
                name &&
              fmt(
                p.format
              ) === format
          );

        if (!fp) {
          fp = {
            name,
            short_team:
              f.short_team ||
              "",
            format,
            matches: 0,
            innings: 0,
            not_outs: 0,
            runs: 0,
            fours: 0,
            sixes: 0,
            hundreds: 0,
            fifties: 0,
            fifty_plus: 0,
            high_score: 0,
            wickets: 0,
            catches: 0,
            stumpings: 0,
            runouts: 0
          };
          formats.push(fp);
        }

        fp.catches =
          num(fp.catches) +
          f.catches;
        if (
          !stats.players[name] &&
          !stats.bowlers[name]
        ) {
          fp.matches =
            num(fp.matches) +
            1;
        }
        fp.stumpings =
          num(fp.stumpings) +
          f.stumpings;
        fp.runouts =
          num(fp.runouts) +
          f.runouts;
      }

      /*
        Team records from the match result.
      */
      const teamA =
        team(match.team_a);

      const teamB =
        team(match.team_b);

      [
        teamA,
        teamB
      ].forEach(
        t => {
          if (!teamRecords[t]) {
            teamRecords[t] = {
              team: t,
              matches: 0,
              wins: 0,
              losses: 0,
              ties: 0,
              draws: 0
            };
          }

          teamRecords[t]
            .matches += 1;
        }
      );

      const winner =
        team(
          match.winner ||
          match.result?.winner
        );

      if (winner) {
        const loser =
          winner === teamA
            ? teamB
            : teamA;

        teamRecords[winner]
          .wins += 1;

        teamRecords[loser]
          .losses += 1;

        const key =
          `${teamA}|${teamB}`;

        const reverse =
          `${teamB}|${teamA}`;

        const hKey =
          headToHead[key]
            ? key
            : reverse;

        if (!headToHead[hKey]) {
          headToHead[hKey] = {
            team:
              hKey.split("|")[0],
            opponent:
              hKey.split("|")[1],
            matches: 0,
            wins: 0,
            losses: 0
          };
        }

        headToHead[hKey]
          .matches += 1;

        headToHead[hKey]
          .wins +=
          winner ===
          headToHead[hKey].team
            ? 1
            : 0;

        headToHead[hKey]
          .losses +=
          winner !==
          headToHead[hKey].team
            ? 1
            : 0;
      } else if (
        /tie/i.test(
          st(
            match.result?.text ||
            match.result
          )
        )
      ) {
        teamRecords[teamA]
          .ties += 1;
        teamRecords[teamB]
          .ties += 1;
      }
    }

    /*
      Rebuild ratings from the resulting format records.
      This is deliberately deterministic.
    */
    for (
      const p of formats
    ) {
      const average =
        num(
          p.average
        );

      const sr =
        num(
          p.strike_rate
        );

      const runs =
        num(
          p.runs
        );

      const wickets =
        num(
          p.wickets
        );

      p.batting_rating =
        +Math.min(
          99.9,
          Math.max(
            1,
            average * .75 +
            sr * .10 +
            Math.log10(
              runs + 10
            ) * 7
          )
        ).toFixed(1);

      p.bowling_rating =
        +Math.min(
          99.9,
          Math.max(
            1,
            wickets * 2.5
          )
        ).toFixed(1);

      p.rating =
        +(
          (
            p.batting_rating +
            p.bowling_rating
          ) / 2
        ).toFixed(1);
    }

    const battingRankings =
      formats
        .slice()
        .sort(
          (a, b) =>
            num(
              b.batting_rating
            ) -
            num(
              a.batting_rating
            )
        )
        .map(
          p => ({
            player: p.name,
            short_team:
              p.short_team,
            format: p.format,
            rating:
              p.batting_rating
          })
        );

    const bowlingRankings =
      formats
        .slice()
        .sort(
          (a, b) =>
            num(
              b.bowling_rating
            ) -
            num(
              a.bowling_rating
            )
        )
        .map(
          p => ({
            player: p.name,
            short_team:
              p.short_team,
            format: p.format,
            rating:
              p.bowling_rating
          })
        );

    const ratings =
      formats.map(p => ({
        player: p.name,
        short_team: p.short_team,
        format: p.format,
        batting_rating: p.batting_rating,
        bowling_rating: p.bowling_rating,
        rating: p.rating
      }));

    return res
      .status(200)
      .setHeader(
        "Cache-Control",
        "no-store, no-cache, must-revalidate"
      )
      .json({
        career_records:
          career,
        players_format:
          formats,
        batting_rankings:
          battingRankings,
        bowling_rankings:
          bowlingRankings,
        ratings:
          ratings,
        team_records:
          Object.values(
            teamRecords
          ),
        opponent_records:
          Object.values(
            headToHead
          )
      });

  } catch (error) {
    console.error(
      "stats API error:",
      error
    );

    return res
      .status(500)
      .json({
        error:
          error?.message ||
          "Stats calculation failed"
      });
  }
}
