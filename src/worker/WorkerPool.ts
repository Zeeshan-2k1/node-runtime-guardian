import { Worker } from 'worker_threads';
import { WorkerPoolConfig } from '../types';

interface Task<TData, TResult> {
  id: string;
  data: TData;
  resolve: (value: TResult) => void;
  reject: (error: Error) => void;
}

/**
 * Managed worker thread pool with queue management
 */
export class WorkerPool {
  private workers: Worker[] = [];
  private queue: Task<unknown, unknown>[] = [];
  private activeTasks: Map<string, Task<unknown, unknown>> = new Map();
  private workerTaskMap: Map<Worker, string> = new Map(); // Track which worker handles which task
  private config: Required<WorkerPoolConfig>;
  private workerScript: string;
  private isShuttingDown = false;

  constructor(workerScript: string, config: WorkerPoolConfig = {}) {
    this.workerScript = workerScript;
    this.config = {
      enabled: config.enabled ?? true,
      poolSize: config.poolSize ?? 4,
      maxQueueSize: config.maxQueueSize ?? 100,
    };

    if (this.config.enabled) {
      this.initializeWorkers();
    }
  }

  /**
   * Run a task in the worker pool
   */
  async run<TResult>(data: unknown): Promise<TResult> {
    if (!this.config.enabled) {
      throw new Error('Worker pool is not enabled');
    }

    if (this.isShuttingDown) {
      throw new Error('Worker pool is shutting down');
    }

    // Check queue size
    if (this.queue.length >= this.config.maxQueueSize) {
      throw new Error(
        `Worker pool queue is full (${this.config.maxQueueSize} tasks)`
      );
    }

    return new Promise<TResult>((resolve, reject) => {
      const task: Task<unknown, TResult> = {
        id: `${Date.now()}-${Math.random()}`,
        data,
        resolve,
        reject,
      };

      this.queue.push(task as Task<unknown, unknown>);
      this.processQueue();
    });
  }

  /**
   * Get current queue size
   */
  getQueueSize(): number {
    return this.queue.length;
  }

  /**
   * Get number of active tasks
   */
  getActiveTasks(): number {
    return this.activeTasks.size;
  }

  /**
   * Get pool statistics
   */
  getStats() {
    return {
      poolSize: this.workers.length,
      activeTasks: this.activeTasks.size,
      queueSize: this.queue.length,
      availableWorkers: this.workers.filter((w) => !this.isWorkerBusy(w))
        .length,
    };
  }

  /**
   * Shutdown the worker pool
   */
  async shutdown(): Promise<void> {
    this.isShuttingDown = true;

    // Reject all queued tasks
    while (this.queue.length > 0) {
      const task = this.queue.shift();
      if (task) {
        task.reject(new Error('Worker pool is shutting down'));
      }
    }

    // Wait for active tasks to complete (with timeout)
    const activeTaskPromises = Array.from(this.activeTasks.values()).map(
      (task) =>
        new Promise<void>((resolve) => {
          let checkInterval: NodeJS.Timeout | null = null;
          let timeoutId: NodeJS.Timeout | null = null;

          const cleanup = () => {
            if (checkInterval) {
              clearInterval(checkInterval);
              checkInterval = null;
            }
            if (timeoutId) {
              clearTimeout(timeoutId);
              timeoutId = null;
            }
          };

          checkInterval = setInterval(() => {
            if (!this.activeTasks.has(task.id)) {
              cleanup();
              resolve();
            }
          }, 100);

          // Timeout after 5 seconds (reduced from 30 for faster test cleanup)
          timeoutId = setTimeout(() => {
            cleanup();
            resolve();
          }, 5000);
        })
    );

    await Promise.all(activeTaskPromises);

    // Terminate all workers with a timeout
    const terminatePromises = this.workers.map((worker) => {
      const terminatePromise = Promise.resolve(worker.terminate()).catch(() => {
        // Ignore errors if worker is already terminated
      });

      return Promise.race([
        terminatePromise,
        new Promise<void>((resolve) => {
          setTimeout(() => {
            // Timeout reached, resolve anyway (worker may still be terminating)
            resolve();
          }, 2000);
        }),
      ]);
    });

    await Promise.all(terminatePromises);

    this.workers = [];
    this.queue = [];
    this.activeTasks.clear();
    this.workerTaskMap.clear();
  }

  private initializeWorkers(): void {
    for (let i = 0; i < this.config.poolSize; i++) {
      this.createWorker();
    }
  }

  private createWorker(): Worker {
    const worker = new Worker(this.workerScript);

    worker.on(
      'message',
      (message: { id: string; result?: unknown; error?: unknown }) => {
        const task = this.activeTasks.get(message.id);
        if (task) {
          this.activeTasks.delete(message.id);
          this.workerTaskMap.delete(worker);

          if (message.error) {
            const errorMessage =
              message.error instanceof Error
                ? message.error.message
                : String(message.error);
            task.reject(new Error(errorMessage));
          } else {
            task.resolve(message.result);
          }

          // Process next task in queue
          this.processQueue();
        }
      }
    );

    worker.on('error', (error) => {
      console.error('Worker error:', error);
      // Remove worker and create a new one
      const index = this.workers.indexOf(worker);
      if (index > -1) {
        this.workers.splice(index, 1);
        this.createWorker();
      }
    });

    worker.on('exit', (code) => {
      if (code !== 0 && !this.isShuttingDown) {
        // Worker crashed, replace it
        const index = this.workers.indexOf(worker);
        if (index > -1) {
          this.workers.splice(index, 1);
          this.createWorker();
        }
      }
    });

    this.workers.push(worker);
    return worker;
  }

  private processQueue(): void {
    if (this.isShuttingDown || this.queue.length === 0) {
      return;
    }

    const availableWorker = this.workers.find((w) => !this.isWorkerBusy(w));
    if (!availableWorker) {
      return; // All workers are busy
    }

    const task = this.queue.shift();
    if (!task) {
      return;
    }

    this.activeTasks.set(task.id, task);
    this.workerTaskMap.set(availableWorker, task.id);

    try {
      availableWorker.postMessage({
        id: task.id,
        data: task.data,
      });
    } catch (error) {
      this.activeTasks.delete(task.id);
      this.workerTaskMap.delete(availableWorker);
      task.reject(error as Error);
      this.processQueue();
    }
  }

  private isWorkerBusy(worker: Worker): boolean {
    // A worker is busy if it has an active task assigned to it
    return this.workerTaskMap.has(worker);
  }
}
