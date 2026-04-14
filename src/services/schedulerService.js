// Scheduler service backed by node-schedule
// - addSchedule: schedules a job based on fireDate
// - rescheduleJob: update the fireDate of an existing schedule
// - cancelJob: cancel a scheduled job
// Behavior: When a job enters the trigger window (env minutes), it enqueues into the
//           in-memory priority queue with a delay up to the exact fire time.

import schedule from 'node-schedule';

// Import stimulatePointValue dynamically to avoid circular dependency
import { stimulatePointValue } from './pointValueStimulator.js';
import {  QueueService } from './queueService.js';
// Cron-based scheduler state
const activeJobs = new Map(); // Map<string, schedule.Job>
const jobCallbacks = new Map(); // Map<string, Function>

const MAX_DELAY_MS = Number.parseInt(process.env.SCHEDULER_MAX_DELAY_MS || '', 10) >= 0
  ? Number.parseInt(process.env.SCHEDULER_MAX_DELAY_MS, 10)
  : 5000; // default: 5s tolerance

function isJobDelayed(fireDate) {
  try {
    const fired = fireDate instanceof Date ? fireDate.getTime() : new Date(fireDate).getTime();
    return Date.now() - fired > MAX_DELAY_MS;
  } catch {
    return false;
  }
}

function convertQuartzToStandard(quartzCron) {
  if (typeof quartzCron !== 'string') return quartzCron;
  const parts = quartzCron.trim().split(/\s+/);
  // Quartz: seconds minutes hours day-of-month month day-of-week [year]
  if (parts.length === 6 || parts.length === 7) {
    // drop seconds (and ignore year if present)
    const std = parts.slice(1, 6).join(' ');
    return std;
  }
  // If already standard 5-part cron
  return quartzCron;
}
// Cron-based API (as requested)
// Function to schedule a job
export function scheduleJob(jobId, cronExpression, callback) {
  const standardCron = convertQuartzToStandard(cronExpression);
  const job = schedule.scheduleJob(standardCron, function (fireDate) {
    if (isJobDelayed(fireDate)) {
      return;
    }
    try {
      callback?.();
    } catch (err) {
      console.error(`Scheduled job ${jobId} callback error:`, err);
    }
  });

  if (job) {
    activeJobs.set(jobId, job);
    if (typeof callback === 'function') jobCallbacks.set(jobId, callback);
    console.info(`Scheduled job ${jobId} with CRON: ${cronExpression}`);
  } else {
    console.error(`Failed to schedule job ${jobId} with CRON: ${cronExpression}`);
  }
}

// Reschedule
export function rescheduleJob(jobId, quartzCron) {
  const job = activeJobs.get(jobId);
  const standardCron = convertQuartzToStandard(quartzCron);
  if (job) {
    job.reschedule(standardCron);
    console.info(`Re-schedule job ${jobId}`);
  } else {
    console.info(`Job ${jobId} not found, scheduling new job`);
    const cb = jobCallbacks.get(jobId) || (() => {});
    scheduleJob(jobId, standardCron, cb);
  }
}

// Function to cancel a scheduled job
export function cancelJob(jobId) {
  const job = activeJobs.get(jobId);
  if (job) {
    try { job.cancel(); } catch {}
    activeJobs.delete(jobId);
    jobCallbacks.delete(jobId);
    console.info(`Canceled job ${jobId}`);
  } else {
    console.info(`Job ${jobId} not found`);
  }
}

// Schedule a sensor for real-time value generation
export async function scheduleSensor(sensorConfig) {
  try {
    if (!sensorConfig || !sensorConfig.id) {
      console.warn('📅 Skipping schedule: sensorConfig.id is missing for sensor', sensorConfig?.pointName || sensorConfig);
      return;
    }
    const jobId = `sensor_${sensorConfig.id}`;
    const cronExpression = sensorConfig.scheduler?.cron || sensorConfig.schedule || '0 */5 * * * *';
    
    console.log(`📅 Scheduling sensor ${sensorConfig.pointName} with cron: ${cronExpression}`);
    
    // Schedule the job to generate values
    scheduleJob(jobId, cronExpression, async () => {
      try {
        QueueService.addPointStimulationToQueue(sensorConfig.id);
      } catch (error) {
        console.error(`❌ Error stimulating sensor ${sensorConfig.pointName}:`, error);
      }
    });
    
    console.log(`✅ Sensor ${sensorConfig.pointName} scheduled successfully`);
    
  } catch (error) {
    console.error('❌ Failed to schedule sensor:', error);
    throw error;
  }
}

export default {
  scheduleJob,
  rescheduleJob,
  cancelJob,
  scheduleSensor,
};
