-- gSGS QA — Test Case Management Schema
-- Database: test_management
-- Auto-created on first run via tc-db.ts if tables don't exist

-- Fix legacy schema: old tables used test_scenario_id, new uses scenario_id
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_scenarios' AND column_name='test_scenario_id')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_scenarios' AND column_name='scenario_id') THEN
    ALTER TABLE test_scenarios RENAME COLUMN test_scenario_id TO scenario_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_scenarios' AND column_name='test_scenario')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_scenarios' AND column_name='scenario') THEN
    ALTER TABLE test_scenarios RENAME COLUMN test_scenario TO scenario;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS test_scenarios (
    id SERIAL PRIMARY KEY,
    scenario_id VARCHAR(50) UNIQUE NOT NULL,       -- e.g., TS-AUTH, TS-USER, TS-FILE
    scenario TEXT NOT NULL,                          -- e.g., "Authentication Flow"
    project VARCHAR(100),                            -- project name from STATUS.md
    module VARCHAR(100),                             -- API module / page section
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS test_cases (
    id SERIAL PRIMARY KEY,
    scenario_id VARCHAR(50) NOT NULL REFERENCES test_scenarios(scenario_id),
    test_case_id VARCHAR(50) UNIQUE NOT NULL,       -- e.g., TC-AUTH-001
    test_case_title TEXT NOT NULL,                    -- e.g., "Login with valid credentials"
    preconditions TEXT,                               -- e.g., "User registered, email verified"
    test_steps TEXT NOT NULL,                         -- numbered steps
    expected_result TEXT NOT NULL,                    -- what should happen
    actual_result TEXT,                               -- what actually happened (filled after run)
    status VARCHAR(20) DEFAULT 'TODO',               -- TODO | PASS | FAIL | SKIP | BLOCKED | PARTIAL
    comment TEXT,                                     -- tester notes, bug IDs, etc.
    severity VARCHAR(10),                             -- S1 | S2 | S3 | S4
    priority VARCHAR(10),                             -- P1 | P2 | P3 | P4
    bug_id VARCHAR(50),                              -- BUG-001 if failed
    endpoint VARCHAR(200),                            -- POST /api/v1/login
    method VARCHAR(10),                              -- GET | POST | PUT | DELETE
    type VARCHAR(20) DEFAULT 'FUNCTIONAL',           -- FUNCTIONAL | BOUNDARY | SECURITY | UX | IDOR
    run_id VARCHAR(50),                              -- links to test_runs
    executed_at TIMESTAMP,
    executed_by VARCHAR(100),                         -- who ran this test
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS test_runs (
    id SERIAL PRIMARY KEY,
    run_id VARCHAR(50) UNIQUE NOT NULL,              -- e.g., RUN-20260608-143022
    project VARCHAR(100),
    phase VARCHAR(20),                                -- Phase 5A, 5B, etc.
    total INTEGER DEFAULT 0,
    passed INTEGER DEFAULT 0,
    failed INTEGER DEFAULT 0,
    skipped INTEGER DEFAULT 0,
    blocked INTEGER DEFAULT 0,
    duration_ms INTEGER,
    executed_by VARCHAR(100),
    started_at TIMESTAMP DEFAULT NOW(),
    completed_at TIMESTAMP
);

-- Fix legacy: drop old status check constraint (used Pending/Pass/Fail, now uses TODO/PASS/FAIL)
ALTER TABLE test_cases DROP CONSTRAINT IF EXISTS test_cases_status_check;

-- Fix legacy: test_cases.scenario_id was INTEGER (FK to id), needs to be VARCHAR (FK to scenario_id text)
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name='test_cases' AND column_name='scenario_id' AND data_type='integer'
  ) THEN
    -- Drop any FK constraint first
    ALTER TABLE test_cases DROP CONSTRAINT IF EXISTS test_cases_scenario_id_fkey;
    -- Change type to VARCHAR
    ALTER TABLE test_cases ALTER COLUMN scenario_id TYPE VARCHAR(50) USING scenario_id::VARCHAR;
  END IF;
END $$;

-- Add unique constraint on scenario_id if missing (after rename from test_scenario_id)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'test_scenarios_scenario_id_key') THEN
    BEGIN
      ALTER TABLE test_scenarios ADD CONSTRAINT test_scenarios_scenario_id_key UNIQUE (scenario_id);
    EXCEPTION WHEN duplicate_table THEN NULL;
    END;
  END IF;
END $$;

-- ── Schema upgrades (safe to re-run — ADD COLUMN IF NOT EXISTS) ──────────────
DO $$ BEGIN
  -- Columns added in v6.1
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='severity') THEN
    ALTER TABLE test_cases ADD COLUMN severity VARCHAR(10);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='priority') THEN
    ALTER TABLE test_cases ADD COLUMN priority VARCHAR(10);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='bug_id') THEN
    ALTER TABLE test_cases ADD COLUMN bug_id VARCHAR(50);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='endpoint') THEN
    ALTER TABLE test_cases ADD COLUMN endpoint VARCHAR(200);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='method') THEN
    ALTER TABLE test_cases ADD COLUMN method VARCHAR(10);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='type') THEN
    ALTER TABLE test_cases ADD COLUMN type VARCHAR(20) DEFAULT 'FUNCTIONAL';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='run_id') THEN
    ALTER TABLE test_cases ADD COLUMN run_id VARCHAR(50);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='executed_at') THEN
    ALTER TABLE test_cases ADD COLUMN executed_at TIMESTAMP;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='executed_by') THEN
    ALTER TABLE test_cases ADD COLUMN executed_by VARCHAR(100);
  END IF;
  -- Scenario columns
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_scenarios' AND column_name='project') THEN
    ALTER TABLE test_scenarios ADD COLUMN project VARCHAR(100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='test_scenarios' AND column_name='module') THEN
    ALTER TABLE test_scenarios ADD COLUMN module VARCHAR(100);
  END IF;
END $$;

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_tc_scenario ON test_cases(scenario_id);
CREATE INDEX IF NOT EXISTS idx_tc_status ON test_cases(status);
CREATE INDEX IF NOT EXISTS idx_tc_run ON test_cases(run_id);
CREATE INDEX IF NOT EXISTS idx_tc_endpoint ON test_cases(endpoint);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_test_cases_modtime ON test_cases;
CREATE TRIGGER update_test_cases_modtime
    BEFORE UPDATE ON test_cases
    FOR EACH ROW EXECUTE FUNCTION update_modified_column();

DROP TRIGGER IF EXISTS update_test_scenarios_modtime ON test_scenarios;
CREATE TRIGGER update_test_scenarios_modtime
    BEFORE UPDATE ON test_scenarios
    FOR EACH ROW EXECUTE FUNCTION update_modified_column();
