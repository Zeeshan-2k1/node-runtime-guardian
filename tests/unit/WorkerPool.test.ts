import { WorkerPool } from '../../src/worker/WorkerPool';
import { join } from 'path';
import { writeFileSync, unlinkSync } from 'fs';

// Create a simple test worker script
const testWorkerScript = join(__dirname, 'test-worker.js');
const workerScriptContent = `
const { parentPort } = require('worker_threads');

parentPort.on('message', (message) => {
  const { id, data } = message;
  
  // Simple echo worker
  setTimeout(() => {
    parentPort.postMessage({
      id,
      result: { echo: data },
    });
  }, 10);
});
`;

// Write worker script before tests
beforeAll(() => {
  writeFileSync(testWorkerScript, workerScriptContent);
});

// Clean up worker script after tests
afterAll(() => {
  try {
    unlinkSync(testWorkerScript);
  } catch (error) {
    // Ignore if file doesn't exist
  }
});

describe('WorkerPool', () => {
  let pool: WorkerPool;

  beforeEach(() => {
    pool = new WorkerPool(testWorkerScript, {
      enabled: true,
      poolSize: 2,
      maxQueueSize: 10,
    });
  });

  afterEach(async () => {
    await pool.shutdown();
  });

  test('should create worker pool', () => {
    expect(pool).toBeDefined();
  });

  test('should get queue size', () => {
    expect(pool.getQueueSize()).toBe(0);
  });

  test('should get active tasks count', () => {
    expect(pool.getActiveTasks()).toBe(0);
  });

  test('should get pool statistics', () => {
    const stats = pool.getStats();
    expect(stats).toHaveProperty('poolSize');
    expect(stats).toHaveProperty('activeTasks');
    expect(stats).toHaveProperty('queueSize');
    expect(stats).toHaveProperty('availableWorkers');
    expect(stats.poolSize).toBeGreaterThan(0);
  });

  test('should run a task', async () => {
    interface TestResult {
      echo: { test: string };
    }
    const result = await pool.run<TestResult>({ test: 'data' });
    expect(result).toBeDefined();
    expect(result.echo).toEqual({ test: 'data' });
  });

  test('should reject when pool is disabled', async () => {
    const disabledPool = new WorkerPool(testWorkerScript, {
      enabled: false,
    });

    await expect(disabledPool.run({ test: 'data' })).rejects.toThrow(
      'Worker pool is not enabled'
    );

    await disabledPool.shutdown();
  });

  test('should handle queue full error', async () => {
    const smallPool = new WorkerPool(testWorkerScript, {
      poolSize: 1,
      maxQueueSize: 2,
    });

    // Submit tasks synchronously to fill queue before any complete
    // With poolSize=1 and maxQueueSize=2:
    // - 1st task: goes to worker (active), queue = []
    // - 2nd task: goes to queue, queue = [task2]
    // - 3rd task: goes to queue, queue = [task2, task3] (maxQueueSize reached)
    // - 4th task: should fail with queue full error (queue.length >= maxQueueSize)
    const promises: Promise<unknown>[] = [];
    for (let i = 0; i < 4; i++) {
      promises.push(smallPool.run({ task: i }).catch((err) => err));
    }

    const results = await Promise.all(promises);
    // At least one should be an error about queue being full
    const hasQueueFullError = results.some(
      (result) =>
        result instanceof Error && result.message.includes('queue is full')
    );
    expect(hasQueueFullError).toBe(true);

    await smallPool.shutdown();
  });

  test('should shutdown gracefully', async () => {
    const task = pool.run({ test: 'data' });
    await expect(pool.shutdown()).resolves.not.toThrow();
    // Wait for task to complete or timeout
    await Promise.race([
      task,
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
  });
});
