NICT Cricket Centre Pro

FEATURES
- Upper-right Menu contains Admin and all records/rankings options.
- No legacy placeholder team name is displayed anywhere.
- Short teams: GCET, GLB, ABES, JSS, KCC.
- 5 teams × 20 players = 100 players.
- Every team: 11 Playing XI + 9 standby/bench.
- Live scorecard shows both teams' Playing XI with roles.
- Live scorecard includes batting card and bowling card.
- JSON upload in Admin.
- JSON team_a/team_b names are normalized to short names.
- Filename format TEAM1_vs_TEAM2.json is supported.
- Uploaded JSON is saved in browser localStorage.
- Harsh Pandey:
  Test: 12 matches, 18 innings, 73.00 avg, 2 hundreds, 8 fifty-plus scores.
  ODI: 17 matches, 60.23 avg, 12 fifty-plus scores.
  T20: 25 matches, 43.00 avg, 12 fifties, 174.33 strike rate.
  Right-hand batter; right-arm part-time bowler.
- Other player averages are kept below 59 and varied to avoid repeated-looking values.
- Test/ODI/T20 batting rankings are separate.
- Career records include 100s, 50+ scores, fours, sixes and wickets.
- Records include most centuries, most 50+ scores, sixes, fours, wickets and catches.
- Supabase-backed match management, player records and format/category rankings.
- Admin routes use a secure HttpOnly session cookie; credentials are server-side.

SETUP
- Run `supabase_schema.sql`, followed by `player_records_schema.sql` in Supabase.
- Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PASSWORD`, and
  `ADMIN_SESSION_SECRET` in Vercel. Never expose the service-role key or admin
  credentials to browser code.
- Deploy the project root to Vercel. See `MULTI_DEVICE_SETUP.md`.

Manual per-format records are stored separately from calculated match statistics.
For a format with a manual record, that record remains authoritative until an
administrator edits it; other formats continue to reflect approved matches.
