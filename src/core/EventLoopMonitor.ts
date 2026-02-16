import { monitorEventLoopDelay } from 'perf_hooks';
import { EventEmitter } from 'events';
import {
  EventLoopConfig,
  EventLoopMetrics,
  WarningEvent,
  MemoryMetrics,
  GCMetrics,
  ThreadPoolMetrics,
  CPUMetrics,
} from '../types';

/**
 * Monitors event loop delay using perf_hooks
 */
export class EventLoopMonitor extends EventEmitter {
  private monitor: ReturnType<typeof monitorEventLoopDelay> | null = null;
  private interval: NodeJS.Timeout | null = null;
  private config: Required<EventLoopConfig>;
  private isRunning = false;

  constructor(config: EventLoopConfig = {}) {
    super();
    this.config = {
      enabled: config.enabled ?? true,
      thresholdMs: config.thresholdMs ?? 100,
      intervalMs: config.intervalMs ?? 1000,
    };
  }

  /**
   * Start monitoring event loop delay
   */
  start(): void {
    if (!this.config.enabled || this.isRunning) {
      return;
    }

    this.monitor = monitorEventLoopDelay({ resolution: 10 });
    this.monitor.enable();

    this.interval = setInterval(() => {
      this.collectMetrics();
    }, this.config.intervalMs);

    this.isRunning = true;
  }

  /**
   * Stop monitoring
   */
  stop(): void {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }

    if (this.monitor) {
      this.monitor.disable();
      this.monitor = null;
    }

    this.isRunning = false;
  }

  /**
   * Collect current metrics
   */
  getMetrics(): EventLoopMetrics {
    if (!this.monitor) {
      return this.getEmptyMetrics();
    }

    const stats = this.monitor;
    return {
      mean: stats.mean / 1e6, // Convert nanoseconds to milliseconds
      max: stats.max / 1e6,
      min: stats.min / 1e6,
      p50: stats.percentile(50) / 1e6,
      p95: stats.percentile(95) / 1e6,
      p99: stats.percentile(99) / 1e6,
    };
  }

  /**
   * Reset monitor statistics
   */
  reset(): void {
    if (this.monitor) {
      this.monitor.reset();
    }
  }

  private collectMetrics(): void {
    const metrics = this.getMetrics();

    if (metrics.mean > this.config.thresholdMs) {
      const emptyMemory: MemoryMetrics = {
        heapUsed: 0,
        heapTotal: 0,
        rss: 0,
        external: 0,
        arrayBuffers: 0,
      };

      const emptyGC: GCMetrics = {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      };

      const emptyThreadPool: ThreadPoolMetrics = {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      };

      const emptyCPU: CPUMetrics = {
        user: 0,
        system: 0,
      };

      const warning: WarningEvent = {
        type: 'eventLoopBlocked',
        message: `Event loop delay exceeded threshold: ${metrics.mean.toFixed(2)}ms > ${this.config.thresholdMs}ms`,
        severity:
          metrics.mean > this.config.thresholdMs * 2 ? 'high' : 'medium',
        metrics: {
          eventLoopDelay: metrics,
          memory: emptyMemory,
          gc: emptyGC,
          threadPool: emptyThreadPool,
          cpu: emptyCPU,
          activeRequests: 0,
          timestamp: Date.now(),
        },
        timestamp: Date.now(),
      };

      this.emit('warning', warning);
      this.emit('eventLoopBlocked', metrics);
    }

    this.emit('metric', metrics);
  }

  private getEmptyMetrics(): EventLoopMetrics {
    return {
      mean: 0,
      max: 0,
      min: 0,
      p50: 0,
      p95: 0,
      p99: 0,
    };
  }
}
