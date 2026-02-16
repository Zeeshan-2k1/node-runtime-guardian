import { EventEmitter } from 'events';
import { RuntimeMetrics } from '../types';

/**
 * Heuristic engine for pattern detection and anomaly detection
 */
export class HeuristicEngine extends EventEmitter {
  private metricsHistory: RuntimeMetrics[] = [];
  private readonly maxHistorySize = 100;

  /**
   * Process new metrics and detect patterns
   */
  processMetrics(metrics: RuntimeMetrics): void {
    this.metricsHistory.push(metrics);
    if (this.metricsHistory.length > this.maxHistorySize) {
      this.metricsHistory.shift();
    }

    // Detect anomalies
    this.detectAnomalies(metrics);

    // Detect trends
    this.detectTrends();
  }

  /**
   * Detect anomalies in current metrics
   */
  private detectAnomalies(metrics: RuntimeMetrics): void {
    if (this.metricsHistory.length < 5) {
      return;
    }

    // Anomaly: Sudden spike in event loop delay
    const recentDelays = this.metricsHistory
      .slice(-5)
      .map((m) => m.eventLoopDelay.mean);
    const avgDelay =
      recentDelays.reduce((a, b) => a + b, 0) / recentDelays.length;
    const currentDelay = metrics.eventLoopDelay.mean;

    if (currentDelay > avgDelay * 3 && currentDelay > 50) {
      this.emit('anomaly', {
        type: 'eventLoopSpike',
        message: `Sudden event loop delay spike: ${currentDelay.toFixed(2)}ms (avg: ${avgDelay.toFixed(2)}ms)`,
        metrics,
      });
    }

    // Anomaly: Sudden memory increase
    const recentMemory = this.metricsHistory
      .slice(-5)
      .map((m) => m.memory.heapUsed);
    const avgMemory =
      recentMemory.reduce((a, b) => a + b, 0) / recentMemory.length;
    const currentMemory = metrics.memory.heapUsed;

    if (
      currentMemory > avgMemory * 1.5 &&
      currentMemory - avgMemory > 50 * 1024 * 1024
    ) {
      // 50MB increase
      this.emit('anomaly', {
        type: 'memorySpike',
        message: `Sudden memory increase: ${(currentMemory / 1024 / 1024).toFixed(2)}MB (avg: ${(avgMemory / 1024 / 1024).toFixed(2)}MB)`,
        metrics,
      });
    }
  }

  /**
   * Detect trends across metrics
   */
  private detectTrends(): void {
    if (this.metricsHistory.length < 20) {
      return;
    }

    const recent = this.metricsHistory.slice(-10);
    const older = this.metricsHistory.slice(-20, -10);

    if (older.length === 0) {
      return;
    }

    // Trend: Increasing event loop delay
    const recentAvgDelay =
      recent.reduce((sum, m) => sum + m.eventLoopDelay.mean, 0) / recent.length;
    const olderAvgDelay =
      older.reduce((sum, m) => sum + m.eventLoopDelay.mean, 0) / older.length;

    if (recentAvgDelay > olderAvgDelay * 1.5 && recentAvgDelay > 10) {
      this.emit('trend', {
        type: 'increasingEventLoopDelay',
        message: `Event loop delay trending upward: ${recentAvgDelay.toFixed(2)}ms (was: ${olderAvgDelay.toFixed(2)}ms)`,
        severity: 'medium',
      });
    }

    // Trend: Increasing memory usage
    const recentAvgMemory =
      recent.reduce((sum, m) => sum + m.memory.heapUsed, 0) / recent.length;
    const olderAvgMemory =
      older.reduce((sum, m) => sum + m.memory.heapUsed, 0) / older.length;

    if (recentAvgMemory > olderAvgMemory * 1.2) {
      this.emit('trend', {
        type: 'increasingMemory',
        message: `Memory usage trending upward: ${(recentAvgMemory / 1024 / 1024).toFixed(2)}MB (was: ${(olderAvgMemory / 1024 / 1024).toFixed(2)}MB)`,
        severity: 'medium',
      });
    }

    // Trend: Increasing GC pressure
    const recentAvgGCPressure =
      recent.reduce((sum, m) => sum + m.gc.gcPressure, 0) / recent.length;
    const olderAvgGCPressure =
      older.reduce((sum, m) => sum + m.gc.gcPressure, 0) / older.length;

    if (
      recentAvgGCPressure > olderAvgGCPressure * 1.3 &&
      recentAvgGCPressure > 0.5
    ) {
      this.emit('trend', {
        type: 'increasingGCPressure',
        message: `GC pressure trending upward: ${(recentAvgGCPressure * 100).toFixed(2)}% (was: ${(olderAvgGCPressure * 100).toFixed(2)}%)`,
        severity: 'high',
      });
    }
  }

  /**
   * Get current health score (0-1, where 1 is healthy)
   */
  getHealthScore(): number {
    if (this.metricsHistory.length === 0) {
      return 1;
    }

    const latest = this.metricsHistory[this.metricsHistory.length - 1];

    // Calculate health based on various factors
    let score = 1.0;

    // Event loop delay penalty
    if (latest.eventLoopDelay.mean > 100) {
      score -= 0.3;
    } else if (latest.eventLoopDelay.mean > 50) {
      score -= 0.15;
    }

    // Memory pressure penalty
    const memoryUsageRatio = latest.memory.heapUsed / latest.memory.heapTotal;
    if (memoryUsageRatio > 0.9) {
      score -= 0.3;
    } else if (memoryUsageRatio > 0.8) {
      score -= 0.15;
    }

    // GC pressure penalty
    if (latest.gc.gcPressure > 0.8) {
      score -= 0.2;
    } else if (latest.gc.gcPressure > 0.6) {
      score -= 0.1;
    }

    // Thread pool saturation penalty
    if (latest.threadPool.saturationLevel > 0.9) {
      score -= 0.2;
    } else if (latest.threadPool.saturationLevel > 0.7) {
      score -= 0.1;
    }

    return Math.max(0, Math.min(1, score));
  }
}
