-- 002_domain.sql — P36 Hydrological domain schema (D-003, D-006, D-007)
-- Adds 7 relational domain tables alongside users & login_rate_limits (9 tables total).

CREATE TABLE IF NOT EXISTS stations (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  external_code TEXT UNIQUE,
  name TEXT NOT NULL,
  river_name TEXT NOT NULL,
  county TEXT NOT NULL,
  basin TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  glofas_lat DOUBLE PRECISION CHECK (glofas_lat IS NULL OR glofas_lat BETWEEN -90 AND 90),
  glofas_lon DOUBLE PRECISION CHECK (glofas_lon IS NULL OR glofas_lon BETWEEN -180 AND 180),
  ca_cm INTEGER,
  ci_cm INTEGER,
  cp_cm INTEGER,
  hysteresis_drop_cm INTEGER NOT NULL DEFAULT 15 CHECK (hysteresis_drop_cm >= 0),
  hysteresis_hold_hours INTEGER NOT NULL DEFAULT 3 CHECK (hysteresis_hold_hours >= 0),
  rapid_rise_cm_per_hour NUMERIC(6, 2) NOT NULL DEFAULT 15.00 CHECK (rapid_rise_cm_per_hour > 0),
  rapid_rise_window_hours INTEGER NOT NULL DEFAULT 6 CHECK (rapid_rise_window_hours > 0),
  upstream_station_id BIGINT REFERENCES stations(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ca_cm IS NULL OR ci_cm IS NULL OR ca_cm < ci_cm),
  CHECK (ci_cm IS NULL OR cp_cm IS NULL OR ci_cm < cp_cm),
  CHECK (ca_cm IS NULL OR cp_cm IS NULL OR ca_cm < cp_cm),
  CHECK (upstream_station_id IS NULL OR upstream_station_id <> id)
);

CREATE TABLE IF NOT EXISTS localities (
  id BIGSERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  county TEXT NOT NULL,
  river_name TEXT NOT NULL,
  reference_station_id BIGINT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  propagation_delay_minutes INTEGER NOT NULL CHECK (propagation_delay_minutes >= 0),
  plain_language_summary TEXT,
  emergency_contacts_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id BIGSERIAL PRIMARY KEY,
  source_code TEXT NOT NULL CHECK (
    source_code IN ('open_meteo_flood', 'inhga_hidro', 'aba_olt_archive', 'field_manual')
  ),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('running', 'ok', 'partial', 'error')),
  records_fetched INTEGER NOT NULL DEFAULT 0 CHECK (records_fetched >= 0),
  records_upserted INTEGER NOT NULL DEFAULT 0 CHECK (records_upserted >= 0),
  error_message TEXT,
  fixture_sha256 TEXT
);

CREATE TABLE IF NOT EXISTS measurements (
  id BIGSERIAL PRIMARY KEY,
  station_id BIGINT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  measured_at TIMESTAMPTZ NOT NULL,
  source_code TEXT NOT NULL CHECK (
    source_code IN ('open_meteo_flood', 'inhga_hidro', 'aba_olt_archive', 'field_manual')
  ),
  -- level_cm allows negative integers relative to local gauge zero (verified in ABA Olt PDF: H=-66 cm)
  level_cm INTEGER,
  discharge_m3s NUMERIC(10, 3) CHECK (discharge_m3s IS NULL OR discharge_m3s >= 0),
  discharge_mean_m3s NUMERIC(10, 3) CHECK (discharge_mean_m3s IS NULL OR discharge_mean_m3s >= 0),
  discharge_max_m3s NUMERIC(10, 3) CHECK (discharge_max_m3s IS NULL OR discharge_max_m3s >= 0),
  discharge_min_m3s NUMERIC(10, 3) CHECK (discharge_min_m3s IS NULL OR discharge_min_m3s >= 0),
  trend_symbol TEXT CHECK (trend_symbol IS NULL OR trend_symbol IN ('+', '=', '-')),
  precipitation_mm NUMERIC(6, 2) CHECK (precipitation_mm IS NULL OR precipitation_mm >= 0),
  is_forecast BOOLEAN NOT NULL DEFAULT FALSE,
  ingestion_run_id BIGINT REFERENCES ingestion_runs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_measurements_station_time_source UNIQUE (station_id, measured_at, source_code),
  CONSTRAINT chk_measurements_value_present CHECK (level_cm IS NOT NULL OR discharge_m3s IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_measurements_station_time_desc
  ON measurements (station_id, measured_at DESC);

CREATE TABLE IF NOT EXISTS official_warnings (
  id BIGSERIAL PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  source_code TEXT NOT NULL DEFAULT 'inhga_hidro' CHECK (
    source_code IN ('inhga_hidro', 'aba_olt_archive')
  ),
  warning_number TEXT,
  severity TEXT NOT NULL CHECK (severity IN ('galben', 'portocaliu', 'rosu')),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  affected_basins TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  source_url TEXT NOT NULL,
  ingestion_run_id BIGINT REFERENCES ingestion_runs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_official_warnings_active_window
  ON official_warnings (ends_at DESC, starts_at DESC);

CREATE TABLE IF NOT EXISTS subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  station_id BIGINT REFERENCES stations(id) ON DELETE CASCADE,
  locality_id BIGINT REFERENCES localities(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'telegram')),
  destination TEXT NOT NULL,
  min_severity TEXT NOT NULL DEFAULT 'atentie' CHECK (
    min_severity IN ('atentie', 'inundatie', 'pericol', 'rapid_rise')
  ),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_subscriptions_target CHECK (station_id IS NOT NULL OR locality_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_active
  ON subscriptions (user_id, is_active);

CREATE TABLE IF NOT EXISTS alerts (
  id BIGSERIAL PRIMARY KEY,
  station_id BIGINT NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  locality_id BIGINT REFERENCES localities(id) ON DELETE SET NULL,
  subscription_id BIGINT REFERENCES subscriptions(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL CHECK (
    alert_type IN (
      'threshold_enter',
      'threshold_escalate',
      'threshold_exit',
      'rapid_rise',
      'downstream_propagation',
      'official_warning'
    )
  ),
  severity TEXT NOT NULL CHECK (severity IN ('normal', 'atentie', 'inundatie', 'pericol')),
  dedup_key TEXT NOT NULL UNIQUE,
  explanation TEXT NOT NULL,
  estimated_arrival_at TIMESTAMPTZ,
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    delivery_status IN ('pending', 'sent', 'failed', 'suppressed')
  ),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alerts_station_created_desc
  ON alerts (station_id, created_at DESC);
