const Bull = require('bull');
const Redis = require('ioredis');
require('dotenv').config();

const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
};

// Test Redis connection
const testRedisConnection = async () => {
  const client = new Redis(redisConfig);
  try {
    await client.ping();
    console.log('✅ Redis connected');
    client.disconnect();
  } catch (err) {
    console.error('❌ Redis connection failed:', err.message);
    client.disconnect();
    process.exit(1);
  }
};

// Create the file processing queue
const createFileQueue = () => {
  const queue = new Bull('file-processing', {
    redis: redisConfig,
    defaultJobOptions: {
      attempts: parseInt(process.env.JOB_MAX_RETRIES) || 3,
      backoff: {
        type: 'exponential',
        delay: 2000, // 2s, 4s, 8s
      },
      removeOnComplete: false,
      removeOnFail: false,
    },
  });

  queue.on('error', (err) => {
    console.error('Queue error:', err.message);
  });

  return queue;
};

module.exports = { redisConfig, testRedisConnection, createFileQueue };
