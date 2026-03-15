const { query } = require('../config/db');

const createFile = async ({ userId, originalName, filePath, fileType, fileSize }) => {
  const result = await query(
    'INSERT INTO files (user_id, original_name, file_path, file_type, file_size) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [userId || null, originalName, filePath, fileType, fileSize]
  );
  return result.rows[0];
};

const getFileById = async (fileId) => {
  const result = await query('SELECT * FROM files WHERE id = $1', [fileId]);
  return result.rows[0] || null;
};

const createJob = async (fileId) => {
  const result = await query(
    "INSERT INTO jobs (file_id, status, progress) VALUES ($1, 'pending', 0) RETURNING *",
    [fileId]
  );
  return result.rows[0];
};

const getJobById = async (jobId) => {
  const result = await query(
    'SELECT j.*, f.original_name, f.file_type, f.file_size FROM jobs j LEFT JOIN files f ON f.id = j.file_id WHERE j.id = $1',
    [jobId]
  );
  return result.rows[0] || null;
};

const updateJobStatus = async (jobId, status, progress = null, errorMsg = null) => {
  if (status === 'processing') {
    await query('UPDATE jobs SET attempts = attempts + 1 WHERE id = $1', [jobId]);
  }
  await query('UPDATE jobs SET status = $2, error_msg = $3 WHERE id = $1', [jobId, status, errorMsg]);
  if (progress !== null) {
    await query('UPDATE jobs SET progress = $2 WHERE id = $1', [jobId, parseInt(progress)]);
  }
  const result = await query('SELECT * FROM jobs WHERE id = $1', [jobId]);
  return result.rows[0];
};

const updateJobProgress = async (jobId, progress) => {
  await query('UPDATE jobs SET progress = $2 WHERE id = $1', [jobId, parseInt(progress)]);
};

const createResult = async ({ jobId, wordCount, paragraphCount, keywords }) => {
  const result = await query(
    'INSERT INTO results (job_id, word_count, paragraph_count, keywords) VALUES ($1, $2, $3, $4) ON CONFLICT (job_id) DO UPDATE SET word_count = $2, paragraph_count = $3, keywords = $4, completed_at = NOW() RETURNING *',
    [jobId, parseInt(wordCount), parseInt(paragraphCount), JSON.stringify(keywords)]
  );
  return result.rows[0];
};

const getResultByJobId = async (jobId) => {
  const result = await query(
    'SELECT r.*, j.status, j.progress, j.error_msg, f.original_name, f.file_type, f.file_size FROM results r JOIN jobs j ON j.id = r.job_id JOIN files f ON f.id = j.file_id WHERE r.job_id = $1',
    [jobId]
  );
  return result.rows[0] || null;
};

const findOrCreateUser = async ({ name, email }) => {
  let result = await query('SELECT * FROM users WHERE email = $1', [email]);
  if (result.rows[0]) return result.rows[0];
  result = await query('INSERT INTO users (name, email) VALUES ($1, $2) RETURNING *', [name, email]);
  return result.rows[0];
};

module.exports = { createFile, getFileById, createJob, getJobById, updateJobStatus, updateJobProgress, createResult, getResultByJobId, findOrCreateUser };