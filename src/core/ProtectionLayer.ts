import { EventEmitter } from 'events';
import { ProtectionConfig, RuntimeMetrics } from '../types';

/**
 * Protection layer for load shedding and request rejection
 */
interface ProtectionLayerConfig {
  enabled: boolean;
  loadShedding: {
    enabled: boolean;
    eventLoopThreshold: number;
    memoryThreshold: number;
    responseCode: number;
    responseMessage: string;
  };
}

export class ProtectionLayer extends EventEmitter {
  private config: ProtectionLayerConfig;
  private isProtectionActive = false;
  private activeRequests = 0;

  constructor(config: ProtectionConfig = {}) {
    super();
    this.config = {
      enabled: config.enabled ?? false,
      loadShedding: {
        enabled: config.loadShedding?.enabled ?? true,
        eventLoopThreshold: config.loadShedding?.eventLoopThreshold ?? 200,
        memoryThreshold: config.loadShedding?.memoryThreshold ?? 0.9,
        responseCode: config.loadShedding?.responseCode ?? 503,
        responseMessage:
          config.loadShedding?.responseMessage ??
          'Service temporarily unavailable',
      },
    };
  }

  /**
   * Check if protection should be active based on metrics
   */
  evaluateProtection(metrics: RuntimeMetrics): boolean {
    if (!this.config.enabled || !this.config.loadShedding.enabled) {
      this.isProtectionActive = false;
      return false;
    }

    const shouldProtect =
      metrics.eventLoopDelay.mean >
        this.config.loadShedding.eventLoopThreshold ||
      metrics.memory.heapUsed / metrics.memory.heapTotal >
        this.config.loadShedding.memoryThreshold;

    if (shouldProtect && !this.isProtectionActive) {
      this.isProtectionActive = true;
      this.emit('protectionActivated', {
        reason: this.getProtectionReason(metrics),
        metrics,
      });
    } else if (!shouldProtect && this.isProtectionActive) {
      this.isProtectionActive = false;
      this.emit('protectionDeactivated', { metrics });
    }

    return this.isProtectionActive;
  }

  /**
   * Check if a request should be rejected
   */
  shouldRejectRequest(metrics?: RuntimeMetrics): boolean {
    if (!this.config.enabled || !this.config.loadShedding.enabled) {
      return false;
    }

    if (metrics) {
      return this.evaluateProtection(metrics);
    }

    return this.isProtectionActive;
  }

  /**
   * Get rejection response details
   */
  getRejectionResponse(): { statusCode: number; message: string } {
    return {
      statusCode: this.config.loadShedding.responseCode,
      message: this.config.loadShedding.responseMessage,
    };
  }

  /**
   * Track active request
   */
  incrementRequest(): void {
    this.activeRequests++;
  }

  /**
   * Track completed request
   */
  decrementRequest(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }

  /**
   * Get current active request count
   */
  getActiveRequests(): number {
    return this.activeRequests;
  }

  /**
   * Get protection status
   */
  isActive(): boolean {
    return this.isProtectionActive;
  }

  private getProtectionReason(metrics: RuntimeMetrics): string {
    const reasons: string[] = [];

    if (
      metrics.eventLoopDelay.mean > this.config.loadShedding.eventLoopThreshold
    ) {
      reasons.push(
        `Event loop delay: ${metrics.eventLoopDelay.mean.toFixed(2)}ms`
      );
    }

    if (
      metrics.memory.heapUsed / metrics.memory.heapTotal >
      this.config.loadShedding.memoryThreshold
    ) {
      reasons.push(
        `Memory usage: ${((metrics.memory.heapUsed / metrics.memory.heapTotal) * 100).toFixed(2)}%`
      );
    }

    return reasons.join(', ');
  }
}
