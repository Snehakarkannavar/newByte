import Queue from 'bull';
// NOTE: Direct Redis connection via Bull will throw MaxRetriesPerRequestError when Redis is not running.
// The following original initialization is commented out to avoid crashing in dev/no-redis environments.
// const priorityQueue = new Queue('priority-queue');

// Optional-safe initialization: only enable queue if explicitly configured
let priorityQueue = null;
try {
  const enableRedis = (process.env.REDIS_ENABLED || '').toString().toLowerCase() === 'true' || Boolean(process.env.REDIS_URL);
  if (enableRedis) {
    // If REDIS_URL is set, Bull will use it. Otherwise default local with safer ioredis options
    const bullOpts = process.env.REDIS_URL
      ? process.env.REDIS_URL
      : {
          redis: {
            host: process.env.REDIS_HOST || '127.0.0.1',
            port: Number(process.env.REDIS_PORT || 6379),
            // Reduce noisy retry errors; you can tune these if running a real Redis
            maxRetriesPerRequest: 1,
            enableReadyCheck: false,
            reconnectOnError: () => false,
          },
        };
    priorityQueue = new Queue('priority-queue', bullOpts);
    // Prevent unhandled promise rejections from bubbling
    priorityQueue.on('error', (e) => {
      try { console.warn('[Queue] error:', e?.message || e); } catch {}
    });
  }
} catch (e) {
  try { console.warn('[Queue] init failed, queue disabled:', e?.message || e); } catch {}
  priorityQueue = null;
}

import { stimulatePointValue } from './pointValueStimulator.js';
import { webcrypto} from 'crypto';

const generateGUID = () => {
    return (
        1e7.toString() + '-' + 1e3.toString() + '-' + 4e3.toString() + '-' + 8e3.toString() + '-' + 1e11.toString()
    ).replace(/[018]/g, (c) =>
        (
            parseInt(c) ^ (webcrypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (parseInt(c) / 4)))
        ).toString(16)
    );
};

const addPointStimulationToQueue = (pointId) => {
    // Validate input early to avoid unhandled rejections
    if (pointId === undefined || pointId === null || pointId === '') {
        try { console.warn('[Queue] Skipping stimulation: invalid pointId', pointId); } catch {}
        return null;
    }
    // If queue is available, enqueue; otherwise, run immediately as a fallback
    if (priorityQueue) {
        try {
            return priorityQueue.add(
                {
                    jobId: generateGUID(),
                    task: 'stimulatePointValue',
                    pointId: String(pointId),
                },
                { priority: 1 }
            );
        } catch (e) {
            try { console.warn('[Queue] add failed, running inline:', e?.message || e); } catch {}
        }
    }
    // Fallback: run asynchronously without queue
    try {
        setImmediate(() => {
            try { stimulatePointValue(pointId); } catch {}
        });
    } catch {
        try { stimulatePointValue(pointId); } catch {}
    }
    return null;
};

export const QueueService = { addPointStimulationToQueue };