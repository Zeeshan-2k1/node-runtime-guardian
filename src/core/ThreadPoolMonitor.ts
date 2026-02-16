import { EventEmitter } from 'events';
import { createHash } from 'crypto';
import {
  ThreadPoolConfig,
  ThreadPoolMetrics,
  WarningEvent,
  EventLoopMetrics,
  MemoryMetrics,
  GCMetrics,
  CPUMetrics,
} from '../types';

/**
 * Monitors thread pool saturation by inferring from async operations latency
 */
export class ThreadPoolMonitor extends EventEmitter {
  private interval: NodeJS.Timeout | null = null;
  private config: Required<ThreadPoolConfig>;
  private isRunning = false;
  private latencyHistory: number[] = [];
  private readonly maxHistorySize = 30;
  private readonly testInterval = 100; // Test every 100ms

  constructor(config: ThreadPoolConfig = {}) {
    super();
    this.config = {
      enabled: config.enabled ?? true,
      saturationThreshold: config.saturationThreshold ?? 0.8, // 80% saturation
    };
  }

  /**
   * Start monitoring thread pool
   */
  start(): void {
    if (!this.config.enabled || this.isRunning) {
      return;
    }

    this.interval = setInterval(() => {
      this.measureLatency();
    }, this.testInterval);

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

    this.isRunning = false;
    this.latencyHistory = [];
  }

  /**
   * Get current thread pool metrics (inferred)
   */
  getMetrics(): ThreadPoolMetrics {
    if (this.latencyHistory.length === 0) {
      return {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      };
    }

    const avgLatency =
      this.latencyHistory.reduce((a, b) => a + b, 0) /
      this.latencyHistory.length;

    // Baseline latency for crypto operations (typically < 1ms when not saturated)
    const baselineLatency = 0.5;
    const latencyRatio = Math.min(avgLatency / baselineLatency, 10); // Cap at 10x

    // Estimate saturation based on latency increase
    // Thread pool has 4 threads by default, so saturation occurs when queue builds up
    const saturationLevel = Math.min(
      (latencyRatio - 1) / 9, // Normalize to 0-1 scale
      1
    );

    // Estimate queue size based on latency (rough heuristic)
    // Higher latency suggests more queued operations
    const estimatedQueueSize = Math.max(0, (latencyRatio - 1) * 4);

    return {
      saturationLevel,
      estimatedQueueSize,
      avgLatency,
    };
  }

  private async measureLatency(): Promise<void> {
    const start = process.hrtime.bigint();

    // Perform a lightweight crypto operation to measure thread pool latency
    try {
      await new Promise<void>((resolve) => {
        createHash('sha256').update('test').digest('hex');
        // Use setImmediate to ensure async execution
        setImmediate(() => {
          resolve();
        });
      });

      const end = process.hrtime.bigint();
      const latencyMs = Number(end - start) / 1e6; // Convert to milliseconds

      this.latencyHistory.push(latencyMs);
      if (this.latencyHistory.length > this.maxHistorySize) {
        this.latencyHistory.shift();
      }

      const metrics = this.getMetrics();

      if (metrics.saturationLevel > this.config.saturationThreshold) {
        const emptyEventLoop: EventLoopMetrics = {
          mean: 0,
          max: 0,
          min: 0,
          p50: 0,
          p95: 0,
          p99: 0,
        };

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

        const emptyCPU: CPUMetrics = {
          user: 0,
          system: 0,
        };

        const warning: WarningEvent = {
          type: 'threadPoolSaturated',
          message: `Thread pool saturation detected: ${(metrics.saturationLevel * 100).toFixed(2)}% (estimated queue: ${metrics.estimatedQueueSize.toFixed(1)})`,
          severity: metrics.saturationLevel > 0.9 ? 'high' : 'medium',
          metrics: {
            eventLoopDelay: emptyEventLoop,
            memory: emptyMemory,
            gc: emptyGC,
            threadPool: metrics,
            cpu: emptyCPU,
            activeRequests: 0,
            timestamp: Date.now(),
          },
          timestamp: Date.now(),
        };

        this.emit('warning', warning);
        this.emit('threadPoolSaturated', metrics);
      }

      this.emit('metric', metrics);
    } catch (error) {
      // Silently handle errors in measurement
    }
  }
}
