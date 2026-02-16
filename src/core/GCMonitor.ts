import { EventEmitter } from 'events';
import {
  GCConfig,
  GCMetrics,
  WarningEvent,
  EventLoopMetrics,
  MemoryMetrics,
  ThreadPoolMetrics,
  CPUMetrics,
} from '../types';

/**
 * Monitors GC pressure by observing heap drop patterns
 */
export class GCMonitor extends EventEmitter {
  private interval: NodeJS.Timeout | null = null;
  private config: Required<GCConfig>;
  private isRunning = false;
  private heapHistory: number[] = [];
  private readonly maxHistorySize = 100;
  private minorGCCount = 0;
  private majorGCCount = 0;
  private lastHeapSize = 0;

  constructor(config: GCConfig = {}) {
    super();
    this.config = {
      enabled: config.enabled ?? true,
      pressureThreshold: config.pressureThreshold ?? 0.7, // 70% pressure
    };
  }

  /**
   * Start monitoring GC
   */
  start(): void {
    if (!this.config.enabled || this.isRunning) {
      return;
    }

    this.lastHeapSize = process.memoryUsage().heapUsed;

    this.interval = setInterval(() => {
      this.collectMetrics();
    }, 100);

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
    this.heapHistory = [];
    this.minorGCCount = 0;
    this.majorGCCount = 0;
  }

  /**
   * Get current GC metrics
   */
  getMetrics(): GCMetrics {
    // Estimate GC cycles by detecting significant heap drops
    // Minor GC: small drops (< 10% of heap)
    // Major GC: large drops (> 10% of heap)
    const estimatedCycles = this.minorGCCount + this.majorGCCount;

    // Calculate GC pressure based on frequency and heap volatility
    const pressure = this.calculatePressure();

    return {
      estimatedCycles,
      minorGCCount: this.minorGCCount,
      majorGCCount: this.majorGCCount,
      gcPressure: pressure,
    };
  }

  private collectMetrics(): void {
    const currentHeap = process.memoryUsage().heapUsed;

    // Detect GC by observing heap drops
    if (this.lastHeapSize > 0 && currentHeap < this.lastHeapSize) {
      const dropSize = this.lastHeapSize - currentHeap;
      const dropPercentage = dropSize / this.lastHeapSize;

      // Minor GC: small drops (typically < 5% of heap)
      if (dropPercentage < 0.05) {
        this.minorGCCount++;
      }
      // Major GC: larger drops (typically > 5% of heap)
      else if (dropPercentage >= 0.05) {
        this.majorGCCount++;
      }
    }

    this.heapHistory.push(currentHeap);
    if (this.heapHistory.length > this.maxHistorySize) {
      this.heapHistory.shift();
    }

    this.lastHeapSize = currentHeap;

    const metrics = this.getMetrics();

    if (metrics.gcPressure > this.config.pressureThreshold) {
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
        type: 'gcPressure',
        message: `GC pressure detected: ${(metrics.gcPressure * 100).toFixed(2)}% (minor: ${metrics.minorGCCount}, major: ${metrics.majorGCCount})`,
        severity: metrics.gcPressure > 0.9 ? 'high' : 'medium',
        metrics: {
          eventLoopDelay: emptyEventLoop,
          memory: emptyMemory,
          gc: metrics,
          threadPool: emptyThreadPool,
          cpu: emptyCPU,
          activeRequests: 0,
          timestamp: Date.now(),
        },
        timestamp: Date.now(),
      };

      this.emit('warning', warning);
      this.emit('gcPressure', metrics);
    }

    this.emit('metric', metrics);
  }

  private calculatePressure(): number {
    if (this.heapHistory.length < 10) {
      return 0;
    }

    // Calculate volatility (standard deviation of heap size)
    const mean =
      this.heapHistory.reduce((a, b) => a + b, 0) / this.heapHistory.length;
    const variance =
      this.heapHistory.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) /
      this.heapHistory.length;
    const volatility = Math.sqrt(variance) / mean; // Normalized volatility

    // Calculate frequency of GC events
    const recentGCs = this.minorGCCount + this.majorGCCount;
    const frequency = Math.min(recentGCs / this.heapHistory.length, 1);

    // Combine volatility and frequency to estimate pressure
    // Higher volatility + higher frequency = higher pressure
    const pressure = Math.min(volatility * 0.5 + frequency * 0.5, 1);

    return pressure;
  }
}
