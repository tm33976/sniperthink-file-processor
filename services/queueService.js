const { createFileQueue } = require('../config/redis');

let fileQueue;

const getQueue = () => {
  if (!fileQueue) {
    fileQueue = createFileQueue();
  }
  return fileQueue;
};

const addJobToQueue = async (jobId, fileId, filePath, fileType) => {
  const queue = getQueue();
  const job = await queue.add(
    { jobId, fileId, filePath, fileType },
    {
      jobId: jobId, // use our DB job ID as Bull job ID for easy lookup
      attempts: parseInt(process.env.JOB_MAX_RETRIES) || 3,
      backoff: { type: 'exponential', delay: 2000 },
    }
  );
  console.log(`📥 Job ${jobId} added to queue (Bull ID: ${job.id})`);
  return job;
};

const getQueueStats = async () => {
  const queue = getQueue();
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    queue.getWaitingCount(),
    queue.getActiveCount(),
    queue.getCompletedCount(),
    queue.getFailedCount(),
    queue.getDelayedCount(),
  ]);
  return { waiting, active, completed, failed, delayed };
};

module.exports = { getQueue, addJobToQueue, getQueueStats };
