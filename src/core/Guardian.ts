import { EventEmitter } from 'events';
import { GuardianConfig, RuntimeMetrics, WarningEvent } from '../types';
import { EventLoopMonitor } from './EventLoopMonitor';
import { MemoryMonitor } from './MemoryMonitor';
import { ThreadPoolMonitor } from './ThreadPoolMonitor';
import { GCMonitor } from './GCMonitor';
import { HeuristicEngine } from './HeuristicEngine';
import { ProtectionLayer } from './ProtectionLayer';
import { AlertManager } from '../alerting/AlertManager';

/**
 * Main Guardian class that orchestrates all monitoring and protection
 */
export class Guardian extends EventEmitter {
  private config: GuardianConfig;
  private eventLoopMonitor: EventLoopMonitor;
  private memoryMonitor: MemoryMonitor;
  private threadPoolMonitor: ThreadPoolMonitor;
  private gcMonitor: GCMonitor;
  private heuristicEngine: HeuristicEngine;
  private protectionLayer: ProtectionLayer;
  private alertManager: AlertManager | null = null;
  private isRunning = false;
  private metricsInterval: NodeJS.Timeout | null = null;
  private lastCPUTime = process.cpuUsage();

  constructor(config: GuardianConfig = {}) {
    super();
    this.config = config;

    // Initialize monitors
    this.eventLoopMonitor = new EventLoopMonitor(config.eventLoop);
    this.memoryMonitor = new MemoryMonitor(config.memory);
    this.threadPoolMonitor = new ThreadPoolMonitor(config.threadPool);
    this.gcMonitor = new GCMonitor(config.gc);
    this.heuristicEngine = new HeuristicEngine();
    this.protectionLayer = new ProtectionLayer(config.protection);
    if (config.alerting?.enabled) {
      this.alertManager = new AlertManager(this, config.alerting);
    }

    // Wire up monitor events
    this.setupMonitorEvents();
  }

  /**
   * Initialize and start monitoring
   */
  init(config?: GuardianConfig): void {
    if (config) {
      this.config = { ...this.config, ...config };
    }

    this.start();
  }

  /**
   * Start all monitors
   */
  start(): void {
    if (this.isRunning) {
      return;
    }

    this.eventLoopMonitor.start();
    this.memoryMonitor.start();
    this.threadPoolMonitor.start();
    this.gcMonitor.start();

    if (this.alertManager) {
      this.alertManager.start();
    }

    // Collect aggregated metrics periodically
    this.metricsInterval = setInterval(() => {
      this.collectAggregatedMetrics();
    }, 1000);

    this.isRunning = true;
    this.emit('started');
  }

  /**
   * Stop all monitors
   */
  stop(): void {
    if (!this.isRunning) {
      return;
    }

    this.eventLoopMonitor.stop();
    this.memoryMonitor.stop();
    this.threadPoolMonitor.stop();
    this.gcMonitor.stop();

    if (this.metricsInterval) {
      clearInterval(this.metricsInterval);
      this.metricsInterval = null;
    }

    if (this.alertManager) {
      this.alertManager.stop();
    }

    this.isRunning = false;
    this.emit('stopped');
  }

  /**
   * Get current aggregated metrics
   */
  getMetrics(): RuntimeMetrics {
    const cpu = this.getCPUMetrics();

    return {
      eventLoopDelay: this.eventLoopMonitor.getMetrics(),
      memory: this.memoryMonitor.getMetrics(),
      gc: this.gcMonitor.getMetrics(),
      threadPool: this.threadPoolMonitor.getMetrics(),
      cpu,
      activeRequests: this.protectionLayer.getActiveRequests(),
      timestamp: Date.now(),
    };
  }

  /**
   * Get health score from heuristic engine
   */
  getHealthScore(): number {
    return this.heuristicEngine.getHealthScore();
  }

  /**
   * Check if protection is active
   */
  isProtectionActive(): boolean {
    return this.protectionLayer.isActive();
  }

  /**
   * Check if a request should be rejected
   */
  shouldRejectRequest(): boolean {
    return this.protectionLayer.shouldRejectRequest(this.getMetrics());
  }

  /**
   * Get rejection response details
   */
  getRejectionResponse(): { statusCode: number; message: string } {
    return this.protectionLayer.getRejectionResponse();
  }

  /**
   * Track incoming request
   */
  trackRequest(): void {
    this.protectionLayer.incrementRequest();
  }

  /**
   * Track completed request
   */
  trackRequestComplete(): void {
    this.protectionLayer.decrementRequest();
  }

  /**
   * Get protection layer instance
   */
  getProtectionLayer(): ProtectionLayer {
    return this.protectionLayer;
  }

  /**
   * Get heuristic engine instance
   */
  getHeuristicEngine(): HeuristicEngine {
    return this.heuristicEngine;
  }

  private setupMonitorEvents(): void {
    // Forward warnings from monitors
    this.eventLoopMonitor.on('warning', (warning: WarningEvent) => {
      this.emit('warning', warning);
      this.emit('eventLoopBlocked', warning);
    });

    this.memoryMonitor.on('warning', (warning: WarningEvent) => {
      this.emit('warning', warning);
      if (warning.type === 'memoryDrift') {
        this.emit('memoryDrift', warning);
      }
    });

    this.threadPoolMonitor.on('warning', (warning: WarningEvent) => {
      this.emit('warning', warning);
      this.emit('threadPoolSaturated', warning);
    });

    this.gcMonitor.on('warning', (warning: WarningEvent) => {
      this.emit('warning', warning);
      this.emit('gcPressure', warning);
    });

    // Forward heuristic engine events
    this.heuristicEngine.on('anomaly', (data) => {
      this.emit('anomaly', data);
    });

    this.heuristicEngine.on('trend', (data) => {
      this.emit('trend', data);
    });

    // Forward protection layer events
    this.protectionLayer.on('protectionActivated', (data) => {
      this.emit('protectionActivated', data);
    });

    this.protectionLayer.on('protectionDeactivated', (data) => {
      this.emit('protectionDeactivated', data);
    });
  }

  private collectAggregatedMetrics(): void {
    const metrics = this.getMetrics();

    // Process metrics through heuristic engine
    this.heuristicEngine.processMetrics(metrics);

    // Evaluate protection
    this.protectionLayer.evaluateProtection(metrics);

    // Emit aggregated metrics
    this.emit('metric', metrics);
  }

  private getCPUMetrics() {
    const currentCPU = process.cpuUsage();
    const userDelta = currentCPU.user - this.lastCPUTime.user;
    const systemDelta = currentCPU.system - this.lastCPUTime.system;
    this.lastCPUTime = currentCPU;

    // Convert from microseconds to milliseconds
    return {
      user: userDelta / 1000,
      system: systemDelta / 1000,
    };
  }
}
