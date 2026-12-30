-- =============================================================================
-- PitchCalc - Cricket Score Calculator
-- MySQL 8.x / MariaDB Schema for InfinityFree Free Shared Hosting
-- Import this file via InfinityFree Control Panel -> phpMyAdmin
-- =============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Users
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  preferred_format ENUM('T10','T20','ODI','TEST','CUSTOM') NOT NULL DEFAULT 'T20',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Matches
CREATE TABLE IF NOT EXISTS matches (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  format ENUM('T10','T20','ODI','TEST','CUSTOM') NOT NULL DEFAULT 'T20',
  overs_per_innings INT UNSIGNED NULL,
  max_innings TINYINT UNSIGNED NOT NULL DEFAULT 2,
  max_overs_per_bowler INT UNSIGNED NULL,
  free_hit_enabled TINYINT(1) NOT NULL DEFAULT 1,
  venue VARCHAR(160) NULL,
  toss_winner_side ENUM('A','B') NOT NULL DEFAULT 'A',
  toss_decision ENUM('bat','bowl') NOT NULL DEFAULT 'bat',
  batting_first_side ENUM('A','B') NOT NULL DEFAULT 'A',
  status ENUM('setup','live','innings_break','completed') NOT NULL DEFAULT 'setup',
  winner_side ENUM('A','B') NULL,
  result_summary VARCHAR(255) NOT NULL DEFAULT 'Match not started',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_matches_user (user_id, updated_at),
  CONSTRAINT fk_matches_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Teams
CREATE TABLE IF NOT EXISTS teams (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  side ENUM('A','B') NOT NULL,
  name VARCHAR(120) NOT NULL,
  short_name VARCHAR(12) NOT NULL DEFAULT '',
  UNIQUE KEY uq_teams_match_side (match_id, side),
  CONSTRAINT fk_teams_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Players
CREATE TABLE IF NOT EXISTS players (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  team_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  role ENUM('batter','bowler','all_rounder','wicket_keeper') NOT NULL DEFAULT 'all_rounder',
  is_playing_xi TINYINT(1) NOT NULL DEFAULT 1,
  batting_order TINYINT UNSIGNED NOT NULL DEFAULT 1,
  KEY idx_players_team (team_id, batting_order),
  KEY idx_players_match (match_id),
  CONSTRAINT fk_players_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_players_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Innings
CREATE TABLE IF NOT EXISTS innings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  innings_number TINYINT UNSIGNED NOT NULL,
  batting_team_id INT UNSIGNED NOT NULL,
  bowling_team_id INT UNSIGNED NOT NULL,
  opening_striker_id INT UNSIGNED NULL,
  opening_non_striker_id INT UNSIGNED NULL,
  opening_bowler_id INT UNSIGNED NULL,
  current_striker_id INT UNSIGNED NULL,
  current_non_striker_id INT UNSIGNED NULL,
  current_bowler_id INT UNSIGNED NULL,
  last_completed_bowler_id INT UNSIGNED NULL,
  override_striker_id INT UNSIGNED NULL,
  override_non_striker_id INT UNSIGNED NULL,
  override_bowler_id INT UNSIGNED NULL,
  total_runs INT UNSIGNED NOT NULL DEFAULT 0,
  total_wickets TINYINT UNSIGNED NOT NULL DEFAULT 0,
  legal_balls INT UNSIGNED NOT NULL DEFAULT 0,
  completed_overs INT UNSIGNED NOT NULL DEFAULT 0,
  balls_in_over TINYINT UNSIGNED NOT NULL DEFAULT 0,
  run_rate DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  target INT UNSIGNED NULL,
  remaining_runs INT UNSIGNED NULL,
  remaining_balls INT UNSIGNED NULL,
  required_run_rate DECIMAL(6,2) NULL,
  is_free_hit TINYINT(1) NOT NULL DEFAULT 0,
  is_complete TINYINT(1) NOT NULL DEFAULT 0,
  completion_reason VARCHAR(32) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_innings_match_num (match_id, innings_number),
  KEY idx_innings_match (match_id),
  CONSTRAINT fk_innings_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_innings_bat_team FOREIGN KEY (batting_team_id) REFERENCES teams(id) ON DELETE CASCADE,
  CONSTRAINT fk_innings_bowl_team FOREIGN KEY (bowling_team_id) REFERENCES teams(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Deliveries (ball-by-ball event log with client_event_id deduplication)
CREATE TABLE IF NOT EXISTS deliveries (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  innings_id INT UNSIGNED NOT NULL,
  client_event_id VARCHAR(64) NOT NULL,
  sequence_num INT UNSIGNED NOT NULL,
  over_number INT UNSIGNED NOT NULL DEFAULT 1,
  ball_in_over TINYINT UNSIGNED NOT NULL DEFAULT 0,
  striker_id INT UNSIGNED NOT NULL,
  non_striker_id INT UNSIGNED NOT NULL,
  bowler_id INT UNSIGNED NOT NULL,
  bat_runs TINYINT UNSIGNED NOT NULL DEFAULT 0,
  extra_type ENUM('none','wide','no_ball','bye','leg_bye','penalty') NOT NULL DEFAULT 'none',
  extra_runs TINYINT UNSIGNED NOT NULL DEFAULT 0,
  no_ball_sub_type ENUM('none','bat','bye','leg_bye') NOT NULL DEFAULT 'none',
  is_boundary TINYINT(1) NOT NULL DEFAULT 0,
  is_legal TINYINT(1) NOT NULL DEFAULT 1,
  is_free_hit_ball TINYINT(1) NOT NULL DEFAULT 0,
  total_runs TINYINT UNSIGNED NOT NULL DEFAULT 0,
  bowler_runs TINYINT UNSIGNED NOT NULL DEFAULT 0,
  batter_faced TINYINT(1) NOT NULL DEFAULT 1,
  is_wicket TINYINT(1) NOT NULL DEFAULT 0,
  is_retired_hurt TINYINT(1) NOT NULL DEFAULT 0,
  display_label VARCHAR(24) NOT NULL DEFAULT '0',
  wicket_type VARCHAR(32) NULL,
  dismissed_batter_id INT UNSIGNED NULL,
  fielder_id INT UNSIGNED NULL,
  new_batter_id INT UNSIGNED NULL,
  batters_crossed TINYINT(1) NOT NULL DEFAULT 0,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_deliveries_client_event (client_event_id),
  KEY idx_deliveries_innings_seq (innings_id, is_deleted, sequence_num),
  KEY idx_deliveries_match (match_id),
  CONSTRAINT fk_deliveries_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_deliveries_innings FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Wickets (fall of wickets summary, regenerated on replay)
CREATE TABLE IF NOT EXISTS wickets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  innings_id INT UNSIGNED NOT NULL,
  delivery_id INT UNSIGNED NOT NULL,
  wicket_number TINYINT UNSIGNED NOT NULL,
  dismissal_type VARCHAR(32) NOT NULL,
  dismissed_batter_id INT UNSIGNED NOT NULL,
  bowler_id INT UNSIGNED NOT NULL,
  fielder_id INT UNSIGNED NULL,
  score_at_fall INT UNSIGNED NOT NULL,
  overs_at_fall VARCHAR(12) NOT NULL,
  dismissal_text VARCHAR(160) NOT NULL,
  credited_to_bowler TINYINT(1) NOT NULL DEFAULT 0,
  partnership_runs INT UNSIGNED NOT NULL DEFAULT 0,
  partnership_balls INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_wickets_innings (innings_id, wicket_number),
  CONSTRAINT fk_wickets_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_wickets_innings FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE CASCADE,
  CONSTRAINT fk_wickets_delivery FOREIGN KEY (delivery_id) REFERENCES deliveries(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Extras (per-innings breakdown, regenerated on replay)
CREATE TABLE IF NOT EXISTS extras (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  innings_id INT UNSIGNED NOT NULL,
  wides INT UNSIGNED NOT NULL DEFAULT 0,
  no_balls INT UNSIGNED NOT NULL DEFAULT 0,
  byes INT UNSIGNED NOT NULL DEFAULT 0,
  leg_byes INT UNSIGNED NOT NULL DEFAULT 0,
  penalty INT UNSIGNED NOT NULL DEFAULT 0,
  total_extras INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_extras_innings (innings_id),
  CONSTRAINT fk_extras_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_extras_innings FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Batting Scorecards (regenerated deterministically on replay)
CREATE TABLE IF NOT EXISTS batting_scorecards (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  innings_id INT UNSIGNED NOT NULL,
  player_id INT UNSIGNED NOT NULL,
  batting_order SMALLINT UNSIGNED NOT NULL DEFAULT 999,
  runs INT UNSIGNED NOT NULL DEFAULT 0,
  balls INT UNSIGNED NOT NULL DEFAULT 0,
  fours INT UNSIGNED NOT NULL DEFAULT 0,
  sixes INT UNSIGNED NOT NULL DEFAULT 0,
  strike_rate DECIMAL(7,2) NOT NULL DEFAULT 0.00,
  status ENUM('yet_to_bat','not_out','out','retired_hurt') NOT NULL DEFAULT 'yet_to_bat',
  dismissal_text VARCHAR(160) NOT NULL DEFAULT '',
  is_on_strike TINYINT(1) NOT NULL DEFAULT 0,
  is_currently_batting TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY uq_batting_innings_player (innings_id, player_id),
  KEY idx_batting_innings_order (innings_id, batting_order),
  CONSTRAINT fk_batting_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_batting_innings FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE CASCADE,
  CONSTRAINT fk_batting_player FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Bowling Scorecards (regenerated deterministically on replay)
CREATE TABLE IF NOT EXISTS bowling_scorecards (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  match_id INT UNSIGNED NOT NULL,
  innings_id INT UNSIGNED NOT NULL,
  player_id INT UNSIGNED NOT NULL,
  legal_balls INT UNSIGNED NOT NULL DEFAULT 0,
  overs_display VARCHAR(12) NOT NULL DEFAULT '0.0',
  maidens INT UNSIGNED NOT NULL DEFAULT 0,
  runs INT UNSIGNED NOT NULL DEFAULT 0,
  wickets TINYINT UNSIGNED NOT NULL DEFAULT 0,
  economy DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  wides INT UNSIGNED NOT NULL DEFAULT 0,
  wide_deliveries INT UNSIGNED NOT NULL DEFAULT 0,
  no_balls INT UNSIGNED NOT NULL DEFAULT 0,
  no_ball_deliveries INT UNSIGNED NOT NULL DEFAULT 0,
  dot_balls INT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_bowling_innings_player (innings_id, player_id),
  KEY idx_bowling_innings (innings_id),
  CONSTRAINT fk_bowling_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  CONSTRAINT fk_bowling_innings FOREIGN KEY (innings_id) REFERENCES innings(id) ON DELETE CASCADE,
  CONSTRAINT fk_bowling_player FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Match History (denormalized quick index per user)
CREATE TABLE IF NOT EXISTS match_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  match_id INT UNSIGNED NOT NULL,
  match_name VARCHAR(160) NOT NULL,
  team_a_name VARCHAR(120) NOT NULL,
  team_b_name VARCHAR(120) NOT NULL,
  team_a_score VARCHAR(40) NOT NULL DEFAULT '—',
  team_b_score VARCHAR(40) NOT NULL DEFAULT '—',
  format ENUM('T10','T20','ODI','TEST','CUSTOM') NOT NULL DEFAULT 'T20',
  status ENUM('setup','live','innings_break','completed') NOT NULL DEFAULT 'setup',
  result_summary VARCHAR(255) NOT NULL DEFAULT 'Match not started',
  match_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_history_match (match_id),
  KEY idx_history_user_date (user_id, match_date),
  CONSTRAINT fk_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
