-- PartyLive Full Database Schema (SQLite WAL mode)
-- Covers all tables in docs/DATA-MODEL.md plus configuration fields from
-- REGISTRATION-AUTH.md, LOTTERY.md, DANMAKU.md, SCREEN-THEME.md, and SCALE-AND-TESTING.md.

CREATE TABLE IF NOT EXISTS admin_user (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'host',
  linked_registrant_id TEXT REFERENCES registrant(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active',
  token TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS registrant (
  id TEXT PRIMARY KEY,
  external_reg_id TEXT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  security_question TEXT NOT NULL,
  security_answer_hash TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  employee_no TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  admin_approval_status TEXT NOT NULL DEFAULT 'pending',
  rejection_reason TEXT NOT NULL DEFAULT '',
  photo_old_path TEXT NOT NULL DEFAULT '',
  photo_now_path TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'onsite',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS registration_import (
  id TEXT PRIMARY KEY,
  imported_at TEXT NOT NULL DEFAULT (datetime('now')),
  total_count INTEGER NOT NULL DEFAULT 0,
  success_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  error_detail TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live',
  allow_join INTEGER NOT NULL DEFAULT 1,
  allow_guest_join INTEGER NOT NULL DEFAULT 1,
  require_registration_approval INTEGER NOT NULL DEFAULT 0,
  current_stage_id TEXT,
  current_lottery_round_id TEXT,
  leaderboard_mode TEXT NOT NULL DEFAULT 'individual',
  danmaku_display_mode TEXT NOT NULL DEFAULT 'half_screen',
  danmaku_min_concurrency INTEGER NOT NULL DEFAULT 3,
  danmaku_max_concurrency INTEGER NOT NULL DEFAULT 8,
  danmaku_cooldown_sec INTEGER NOT NULL DEFAULT 10,
  spotlight_reward_points INTEGER NOT NULL DEFAULT 0,
  screen_view_override TEXT NOT NULL DEFAULT '',
  event_logo_json TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS party_group (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#C81E3A',
  aggregate_method TEXT NOT NULL DEFAULT 'sum'
);

CREATE TABLE IF NOT EXISTS participant (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  registrant_id TEXT REFERENCES registrant(id) ON DELETE SET NULL,
  group_id TEXT REFERENCES party_group(id) ON DELETE SET NULL,
  seq_no INTEGER,
  employee_no TEXT NOT NULL DEFAULT '',
  nickname TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT '😊',
  photo_now_path TEXT NOT NULL DEFAULT '',
  photo_old_path TEXT NOT NULL DEFAULT '',
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  total_score INTEGER NOT NULL DEFAULT 0,
  spotlight_pick_count INTEGER NOT NULL DEFAULT 0,
  is_virtual INTEGER NOT NULL DEFAULT 0,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_participant_session ON participant(session_id);
CREATE INDEX IF NOT EXISTS idx_participant_registrant ON participant(session_id, registrant_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_participant_session_seq ON participant(session_id, seq_no) WHERE seq_no IS NOT NULL;

CREATE TABLE IF NOT EXISTS stage (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL DEFAULT 'question',
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle',
  finalized INTEGER NOT NULL DEFAULT 0,
  opened_at TEXT,
  closed_at TEXT,
  settled_at TEXT,
  -- content fields
  content_mode TEXT NOT NULL DEFAULT 'photo_carousel',
  content_url TEXT NOT NULL DEFAULT '',
  content_config_json TEXT NOT NULL DEFAULT '{}',
  -- question fields
  question_type TEXT NOT NULL DEFAULT 'choice',
  question_text TEXT NOT NULL DEFAULT '',
  photo_url TEXT NOT NULL DEFAULT '',
  options_json TEXT NOT NULL DEFAULT '[]',
  correct_answer TEXT NOT NULL DEFAULT '',
  time_limit_sec INTEGER NOT NULL DEFAULT 30,
  points INTEGER NOT NULL DEFAULT 10,
  -- subjective fields
  scoring_mode TEXT NOT NULL DEFAULT 'host_award',
  target_participant_ids_json TEXT NOT NULL DEFAULT '[]',
  target_display_name TEXT NOT NULL DEFAULT '',
  vote_min INTEGER NOT NULL DEFAULT 1,
  vote_max INTEGER NOT NULL DEFAULT 10,
  aggregate_method TEXT NOT NULL DEFAULT 'average',
  score_multiplier REAL NOT NULL DEFAULT 1,
  -- game fields
  game_subtype TEXT NOT NULL DEFAULT 'match_classic',
  group_count INTEGER NOT NULL DEFAULT 8,
  ranking_rule TEXT NOT NULL DEFAULT 'elapsed_asc',
  rank_rewards_json TEXT NOT NULL DEFAULT '[{"rank":1,"points":30},{"rank":2,"points":20},{"rank":3,"points":15},{"rank":4,"points":10},{"rank":5,"points":8},{"rank":6,"points":6},{"rank":7,"points":5},{"rank":8,"points":4},{"rank":9,"points":3},{"rank":10,"points":2}]',
  pairing_mode TEXT NOT NULL DEFAULT 'same_person',
  pairing_config_json TEXT NOT NULL DEFAULT '[]',
  -- lottery link
  lottery_round_id TEXT,
  -- display & replay controls
  hide_options_until_open INTEGER NOT NULL DEFAULT 0,
  repeatable INTEGER NOT NULL DEFAULT 0,
  round_no INTEGER NOT NULL DEFAULT 1,
  -- internal delta tracking for idempotent re-settlement before finalize
  score_applied_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stage_session ON stage(session_id, order_index);

CREATE TABLE IF NOT EXISTS answer (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  submission_id TEXT NOT NULL,
  answer_value TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  score_awarded INTEGER NOT NULL DEFAULT 0,
  is_conflict INTEGER NOT NULL DEFAULT 0,
  conflicting_payload_json TEXT NOT NULL DEFAULT '',
  answered_at TEXT NOT NULL DEFAULT (datetime('now')),
  latency_ms INTEGER NOT NULL DEFAULT 0,
  UNIQUE (stage_id, participant_id)
);

CREATE TABLE IF NOT EXISTS subjective_vote (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  submission_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  is_conflict INTEGER NOT NULL DEFAULT 0,
  conflicting_payload_json TEXT NOT NULL DEFAULT '',
  voted_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (stage_id, participant_id)
);

CREATE TABLE IF NOT EXISTS host_award_log (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  points INTEGER NOT NULL,
  awarded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS game_result (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  submission_id TEXT NOT NULL,
  elapsed_ms INTEGER NOT NULL,
  correct_count INTEGER NOT NULL,
  rank INTEGER,
  score_awarded INTEGER NOT NULL DEFAULT 0,
  is_conflict INTEGER NOT NULL DEFAULT 0,
  conflicting_payload_json TEXT NOT NULL DEFAULT '',
  synced_via TEXT NOT NULL DEFAULT 'auto',
  client_submitted_at TEXT,
  server_received_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (stage_id, participant_id)
);

CREATE TABLE IF NOT EXISTS game_claim (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage(id) ON DELETE CASCADE,
  pair_id TEXT NOT NULL,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  claimed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (stage_id, pair_id)
);

CREATE TABLE IF NOT EXISTS game_claim_attempt (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES stage(id) ON DELETE CASCADE,
  pair_id TEXT NOT NULL,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  succeeded INTEGER NOT NULL DEFAULT 0,
  attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prize (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'physical',
  points_value INTEGER NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 1,
  image_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lottery_round (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  prize_ids_json TEXT NOT NULL DEFAULT '[]',
  spin_target TEXT NOT NULL DEFAULT 'people',
  spin_style TEXT NOT NULL DEFAULT 'wheel',
  quota_per_draw INTEGER NOT NULL DEFAULT 1,
  target_winner_count INTEGER NOT NULL DEFAULT 1,
  stake_unit_points INTEGER NOT NULL DEFAULT 5,
  min_stake_points INTEGER NOT NULL DEFAULT 5,
  max_tickets_per_person INTEGER NOT NULL DEFAULT 0,
  max_total_tickets INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'idle',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lottery_draw (
  id TEXT PRIMARY KEY,
  lottery_round_id TEXT NOT NULL REFERENCES lottery_round(id) ON DELETE CASCADE,
  draw_index INTEGER NOT NULL,
  winner_participant_ids_json TEXT NOT NULL DEFAULT '[]',
  random_seed TEXT NOT NULL,
  triggered_by TEXT NOT NULL DEFAULT 'host',
  drawn_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lottery_entry (
  id TEXT PRIMARY KEY,
  lottery_round_id TEXT NOT NULL REFERENCES lottery_round(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  staked_points INTEGER NOT NULL,
  tickets INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (lottery_round_id, participant_id)
);

CREATE TABLE IF NOT EXISTS screen_theme (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE REFERENCES session(id) ON DELETE CASCADE,
  preset_key TEXT NOT NULL DEFAULT 'crimson',
  primary_color TEXT NOT NULL DEFAULT '#C81E3A',
  accent_color TEXT NOT NULL DEFAULT '#F5C451',
  surface_color TEXT NOT NULL DEFAULT '#22070D',
  card_color TEXT NOT NULL DEFAULT 'rgba(56, 12, 22, 0.80)',
  card_border_color TEXT NOT NULL DEFAULT 'rgba(245, 196, 81, 0.38)',
  text_color TEXT NOT NULL DEFAULT '#FFF8EC',
  muted_color TEXT NOT NULL DEFAULT '#E9C7B5',
  glow_color TEXT NOT NULL DEFAULT 'rgba(245, 196, 81, 0.5)',
  particle_color TEXT NOT NULL DEFAULT 'rgba(245, 196, 81, 0.7)',
  background_mode TEXT NOT NULL DEFAULT 'preset',
  background_asset_url TEXT NOT NULL DEFAULT '/shared/assets/bg-crimson.jpg',
  idle_title_text TEXT NOT NULL DEFAULT '2026 同学聚会 · 十五周年庆典',
  idle_subtitle_text TEXT NOT NULL DEFAULT '2026.12.20 · 时光不老，我们不散',
  idle_title_style TEXT NOT NULL DEFAULT 'gold-emboss',
  effects_json TEXT NOT NULL DEFAULT '["particles","parallax_zoom","shimmer"]',
  font_scale REAL NOT NULL DEFAULT 1.15,
  media_scale REAL NOT NULL DEFAULT 1.15,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS spotlight_pick_log (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  picked_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS danmaku_preset (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'text',
  label TEXT NOT NULL,
  asset_url TEXT NOT NULL DEFAULT '',
  sound_url TEXT NOT NULL DEFAULT '',
  visual_effect TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS danmaku (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  participant_id TEXT REFERENCES participant(id) ON DELETE SET NULL,
  sender_name TEXT NOT NULL DEFAULT '匿名',
  preset_id TEXT REFERENCES danmaku_preset(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  sound_url TEXT NOT NULL DEFAULT '',
  visual_effect TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS score_ledger (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  participant_id TEXT NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
  stage_id TEXT,
  round_no INTEGER NOT NULL DEFAULT 1,
  source_type TEXT NOT NULL DEFAULT 'stage',
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_score_ledger_participant ON score_ledger(session_id, participant_id, created_at DESC);
