require('dotenv').config();
const { pool } = require('../config/db');

const migrate = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Users table
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name      VARCHAR(255) NOT NULL,
        email     VARCHAR(255) NOT NULL UNIQUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Files table
    await client.query(`
      CREATE TABLE IF NOT EXISTS files (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id      UUID REFERENCES users(id) ON DELETE SET NULL,
        original_name VARCHAR(500) NOT NULL,
        file_path    TEXT NOT NULL,
        file_type    VARCHAR(10) NOT NULL CHECK (file_type IN ('pdf', 'txt')),
        file_size    INTEGER NOT NULL,
        uploaded_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Jobs table
    await client.query(`
      CREATE TABLE IF NOT EXISTS jobs (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        file_id     UUID REFERENCES files(id) ON DELETE CASCADE,
        status      VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
        progress    INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
        attempts    INTEGER NOT NULL DEFAULT 0,
        error_msg   TEXT,
        created_at  TIMESTAMPTZ DEFAULT NOW(),
        updated_at  TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Results table
    await client.query(`
      CREATE TABLE IF NOT EXISTS results (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        job_id           UUID REFERENCES jobs(id) ON DELETE CASCADE UNIQUE,
        word_count       INTEGER NOT NULL DEFAULT 0,
        paragraph_count  INTEGER NOT NULL DEFAULT 0,
        keywords         JSONB NOT NULL DEFAULT '[]',
        completed_at     TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Index for fast job lookups
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_jobs_file_id ON jobs(file_id);
      CREATE INDEX IF NOT EXISTS idx_jobs_status  ON jobs(status);
      CREATE INDEX IF NOT EXISTS idx_files_user_id ON files(user_id);
    `);

    // Auto-update updated_at on jobs
    await client.query(`
      CREATE OR REPLACE FUNCTION update_updated_at()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);

    await client.query(`
      DROP TRIGGER IF EXISTS jobs_updated_at ON jobs;
      CREATE TRIGGER jobs_updated_at
        BEFORE UPDATE ON jobs
        FOR EACH ROW EXECUTE FUNCTION update_updated_at();
    `);

    await client.query('COMMIT');
    console.log('✅ Database migration completed successfully');
    console.log('   Tables created: users, files, jobs, results');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration failed:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
};

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
