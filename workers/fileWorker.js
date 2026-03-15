require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const { createFileQueue } = require('../config/redis');
const { testConnection } = require('../config/db');
const { processFile } = require('../services/fileProcessor');
const { updateJobStatus, updateJobProgress } = require('../models/jobModel');
const { createResult } = require('../models/jobModel');

const CONCURRENCY = parseInt(process.env.WORKER_CONCURRENCY) || 3;

const startWorker = async () => {
  // Ensure DB is connected before processing
  await testConnection();

  const queue = createFileQueue();
  console.log(`\n🚀 File Worker started`);
  console.log(`   Concurrency: ${CONCURRENCY} simultaneous jobs`);
  console.log(`   Max retries: ${process.env.JOB_MAX_RETRIES || 3}`);
  console.log(`   Waiting for jobs...\n`);

  queue.process(CONCURRENCY, async (bullJob) => {
    const { jobId, filePath, fileType } = bullJob.data;
    console.log(`⚙️  Processing job ${jobId} [attempt ${bullJob.attemptsMade + 1}]`);

    try {
      // Mark job as processing
      await updateJobStatus(jobId, 'processing', 0);

      // Progress callback — updates both Bull job and DB
      const onProgress = async (pct) => {
        await bullJob.progress(pct);
        await updateJobProgress(jobId, pct);
        console.log(`   Job ${jobId}: ${pct}%`);
      };

      // Run the file processing pipeline
      const { wordCount, paragraphCount, topKeywords } = await processFile(
        filePath,
        fileType,
        onProgress
      );

      // Save result to DB
      await createResult({
        jobId,
        wordCount,
        paragraphCount,
        keywords: topKeywords,
      });

      // Mark job as completed
      await updateJobStatus(jobId, 'completed', 100);

      console.log(`✅ Job ${jobId} completed — words: ${wordCount}, paragraphs: ${paragraphCount}`);

      return { jobId, wordCount, paragraphCount, keywords: topKeywords };

    } catch (err) {
      console.error(`❌ Job ${jobId} failed [attempt ${bullJob.attemptsMade + 1}]:`, err.message);

      const isLastAttempt = bullJob.attemptsMade + 1 >= (bullJob.opts.attempts || 3);

      if (isLastAttempt) {
        // Final failure — mark in DB
        await updateJobStatus(jobId, 'failed', null, err.message);
        console.error(`   Job ${jobId} permanently failed after all retries`);
      }

      // Re-throw so Bull can handle the retry
      throw err;
    }
  });

  // Queue event listeners 
  queue.on('completed', (job) => {
    console.log(`📦 Bull job ${job.id} completed`);
  });

  queue.on('failed', (job, err) => {
    console.error(`💥 Bull job ${job.id} failed: ${err.message}`);
  });

  queue.on('stalled', (job) => {
    console.warn(`⚠️  Bull job ${job.id} stalled — will be retried`);
  });

  queue.on('waiting', (jobId) => {
    console.log(`⏳ Job ${jobId} is waiting in queue`);
  });

  // Graceful shutdown
  const shutdown = async (signal) => {
    console.log(`\n${signal} received — closing worker gracefully...`);
    await queue.close();
    console.log('Worker shut down.');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

startWorker().catch((err) => {
  console.error('Worker failed to start:', err);
  process.exit(1);
});
