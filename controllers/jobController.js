const { getJobById, getResultByJobId } = require('../models/jobModel');
const { getQueueStats } = require('../services/queueService');

// GET /api/jobs/:jobId — job status + progress
const getJobStatus = async (req, res) => {
  try {
    const { jobId } = req.params;
    const job = await getJobById(jobId);

    if (!job) {
      return res.status(404).json({ error: `Job ${jobId} not found.` });
    }

    res.json({
      jobId: job.id,
      status: job.status,
      progress: job.progress,
      fileName: job.original_name,
      fileType: job.file_type,
      fileSize: job.file_size,
      attempts: job.attempts,
      errorMessage: job.error_msg || null,
      createdAt: job.created_at,
      updatedAt: job.updated_at,
    });

  } catch (err) {
    console.error('Job status error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve job status.' });
  }
};

// GET /api/results/:jobId — processed results
const getJobResult = async (req, res) => {
  try {
    const { jobId } = req.params;

    // First check the job exists
    const job = await getJobById(jobId);
    if (!job) {
      return res.status(404).json({ error: `Job ${jobId} not found.` });
    }

    if (job.status === 'pending' || job.status === 'processing') {
      return res.status(202).json({
        jobId,
        status: job.status,
        progress: job.progress,
        message: 'Job is still processing. Please check back shortly.',
      });
    }

    if (job.status === 'failed') {
      return res.status(422).json({
        jobId,
        status: 'failed',
        error: job.error_msg || 'Processing failed.',
        attempts: job.attempts,
      });
    }

    // Fetch completed result
    const result = await getResultByJobId(jobId);
    if (!result) {
      return res.status(404).json({ error: 'Result not found for this job.' });
    }

    res.json({
      jobId: result.job_id,
      status: 'completed',
      fileName: result.original_name,
      fileType: result.file_type,
      wordCount: result.word_count,
      paragraphCount: result.paragraph_count,
      topKeywords: result.keywords,
      completedAt: result.completed_at,
    });

  } catch (err) {
    console.error('Job result error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve job results.' });
  }
};

// GET /api/queue/stats — queue dashboard stats
const getQueueStatus = async (req, res) => {
  try {
    const stats = await getQueueStats();
    res.json({ queue: 'file-processing', stats });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve queue stats.' });
  }
};

module.exports = { getJobStatus, getJobResult, getQueueStatus };
