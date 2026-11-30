-- Which team a lineup player played for, for matches where both teams are analysed
-- (e.g. a neutral fixture with both sides' players in the lineup).
-- Null = the club's own team (the normal case), so existing lineups are unchanged.
-- The value matches the team name used on events (matches.home_team / matches.away_team).

alter table match_lineups add column if not exists team text;
