import { EventEmitter } from 'events';
import {
  MemoryConfig,
  MemoryMetrics,
  MemoryDrift,
  WarningEvent,
  EventLoopMetrics,
  GCMetrics,
  ThreadPoolMetrics,
  CPUMetrics,
} from '../types';

/**
 * Monitors memory usage and detects drift patterns
 */
export class MemoryMonitor extends EventEmitter {
  private interval: NodeJS.Timeout | null = null;
  private config: Required<MemoryConfig>;
  private isRunning = false;
  private history: MemoryMetrics[] = [];
  private readonly maxHistorySize = 60; // Keep 60 samples for drift detection

  constructor(config: MemoryConfig = {}) {
    super();
    this.config = {
      enabled: config.enabled ?? true,
      rssLimit: config.rssLimit ?? 0,
      heapLimit: config.heapLimit ?? 0,
      externalLimit: config.externalLimit ?? 0,
      driftDetectionEnabled: config.driftDetectionEnabled ?? true,
      driftThreshold: config.driftThreshold ?? 0.1, // 10% growth rate
    };
  }

  /**
   * Start monitoring memory
   */
  start(): void {
    if (!this.config.enabled || this.isRunning) {
      return;
    }

    this.interval = setInterval(() => {
      this.collectMetrics();
    }, 1000);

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
    this.history = [];
  }

  /**
   * Get current memory metrics
   */
  getMetrics(): MemoryMetrics {
    const usage = process.memoryUsage();
    return {
      heapUsed: usage.heapUsed,
      heapTotal: usage.heapTotal,
      rss: usage.rss,
      external: usage.external,
      arrayBuffers: usage.arrayBuffers,
    };
  }

  /**
   * Detect memory drift patterns
   */
  detectDrift(): MemoryDrift | null {
    if (!this.config.driftDetectionEnabled || this.history.length < 10) {
      return null;
    }

    const recent = this.history.slice(-10);
    const older = this.history.slice(0, 10);

    if (older.length === 0) {
      return null;
    }

    const rssGrowthRate =
      (recent[recent.length - 1].rss - older[0].rss) / older[0].rss;
    const heapGrowthRate =
      (recent[recent.length - 1].heapUsed - older[0].heapUsed) /
      older[0].heapUsed;
    const externalGrowthRate =
      (recent[recent.length - 1].external - older[0].external) /
      older[0].external;

    const isLeakSuspected =
      rssGrowthRate > this.config.driftThreshold &&
      heapGrowthRate < rssGrowthRate * 0.5; // RSS growing faster than heap suggests native leak

    return {
      rssGrowthRate,
      heapGrowthRate,
      externalGrowthRate,
      isLeakSuspected,
    };
  }

  private collectMetrics(): void {
    const metrics = this.getMetrics();

    // Add to history
    this.history.push(metrics);
    if (this.history.length > this.maxHistorySize) {
      this.history.shift();
    }

    // Check limits
    if (this.config.rssLimit > 0 && metrics.rss > this.config.rssLimit) {
      this.emitWarning('memoryLimit', 'RSS memory limit exceeded', metrics);
    }

    if (this.config.heapLimit > 0 && metrics.heapUsed > this.config.heapLimit) {
      this.emitWarning('memoryLimit', 'Heap memory limit exceeded', metrics);
    }

    if (
      this.config.externalLimit > 0 &&
      metrics.external > this.config.externalLimit
    ) {
      this.emitWarning(
        'memoryLimit',
        'External memory limit exceeded',
        metrics
      );
    }

    // Detect drift
    const drift = this.detectDrift();
    if (drift && drift.isLeakSuspected) {
      const emptyEventLoop: EventLoopMetrics = {
        mean: 0,
        max: 0,
        min: 0,
        p50: 0,
        p95: 0,
        p99: 0,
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
        type: 'memoryDrift',
        message: `Memory drift detected: RSS growing faster than heap (${(drift.rssGrowthRate * 100).toFixed(2)}% growth)`,
        severity: 'high',
        metrics: {
          eventLoopDelay: emptyEventLoop,
          memory: metrics,
          gc: emptyGC,
          threadPool: emptyThreadPool,
          cpu: emptyCPU,
          activeRequests: 0,
          timestamp: Date.now(),
        },
        timestamp: Date.now(),
      };

      this.emit('warning', warning);
      this.emit('memoryDrift', drift);
    }

    this.emit('metric', metrics);
  }

  private emitWarning(
    type: string,
    message: string,
    metrics: MemoryMetrics
  ): void {
    const emptyEventLoop: EventLoopMetrics = {
      mean: 0,
      max: 0,
      min: 0,
      p50: 0,
      p95: 0,
      p99: 0,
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
      type,
      message,
      severity: 'high',
      metrics: {
        eventLoopDelay: emptyEventLoop,
        memory: metrics,
        gc: emptyGC,
        threadPool: emptyThreadPool,
        cpu: emptyCPU,
        activeRequests: 0,
        timestamp: Date.now(),
      },
      timestamp: Date.now(),
    };

    this.emit('warning', warning);
  }
}
