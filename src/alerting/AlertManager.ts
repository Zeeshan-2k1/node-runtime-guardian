import { EventEmitter } from 'events';
import { Guardian } from '../core/Guardian';
import { WarningEvent, RuntimeMetrics } from '../types';
import {
  AlertChannel,
  AlertChannelConfig,
  AlertPayload,
  AlertDeliveryResult,
  AlertSeverity,
  createChannel,
} from './AlertChannel';

/**
 * Configuration for the alerting subsystem.
 */
export interface AlertingConfig {
  enabled?: boolean;
  cooldownMs?: number;
  channels: AlertChannelConfig[];
}
const MAX_ALERT_HISTORY = 100;

/**
 * AlertManager listens to Guardian events and dispatches notifications
 * through configured channels (Slack, PagerDuty, generic webhooks).
 *
 * Architecture:
 * - Subscribes to Guardian's 'warning', 'anomaly', 'trend', and
 *   'protectionActivated' events.
 * - Maps each event into a normalized AlertPayload.
 * - Applies per-type cooldown to prevent duplicate alerts.
 * - Dispatches to all matching channels (filtered by severity).
 * - Emits 'alertSent' / 'alertFailed' events for observability.
 */
export class AlertManager extends EventEmitter {
  private guardian: Guardian;
  private config: Required<AlertingConfig>;
  private channels: Map<string, AlertChannel> = new Map();
  private isRunning = false;

  private cooldownMap: Map<string, number> = new Map();

  private alertHistory: AlertPayload[] = [];

  private boundOnWarning: ((data: WarningEvent) => void) | null = null;
  private boundOnAnomaly:
    | ((data: {
        type: string;
        message: string;
        metrics: RuntimeMetrics;
      }) => void)
    | null = null;
  private boundOnTrend:
    | ((data: { type: string; message: string; severity: string }) => void)
    | null = null;
  private boundOnProtectionActivated:
    | ((data: { reason: string; metrics: RuntimeMetrics }) => void)
    | null = null;

  constructor(guardian: Guardian, config: AlertingConfig) {
    super();
    this.guardian = guardian;
    this.config = {
      enabled: config.enabled ?? true,
      cooldownMs: config.cooldownMs ?? 60_000,
      channels: config.channels,
    };

    // Instantiate all configured channels
    for (const channelConfig of this.config.channels) {
      const channel = createChannel(channelConfig);
      this.channels.set(channel.name, channel);
    }
  }

  /**
   * Start listening to Guardian events and dispatching alerts.
   */
  start(): void {
    if (!this.config.enabled || this.isRunning) {
      return;
    }

    // ── Warning events (event loop, memory, GC, thread pool) ──
    this.boundOnWarning = (data: WarningEvent) => {
      const alert = this.createAlertPayload(
        data.type,
        data.severity as AlertSeverity,
        this.formatWarningTitle(data.type),
        data.message,
        data.metrics
      );
      this.dispatchAlert(alert);
    };

    // ── Anomaly events (spikes detected by HeuristicEngine) ──
    this.boundOnAnomaly = (data) => {
      const alert = this.createAlertPayload(
        data.type,
        'high', // Anomalies are always high severity
        this.formatAnomalyTitle(data.type),
        data.message,
        data.metrics
      );
      this.dispatchAlert(alert);
    };

    this.boundOnTrend = (data) => {
      const severity = (data.severity as AlertSeverity) || 'medium';
      const alert = this.createAlertPayload(
        data.type,
        severity,
        this.formatTrendTitle(data.type),
        data.message
      );
      this.dispatchAlert(alert);
    };
    this.boundOnProtectionActivated = (data) => {
      const alert = this.createAlertPayload(
        'protectionActivated',
        'critical',
        'Load Shedding Activated',
        `Protection layer activated: ${data.reason}`,
        data.metrics
      );
      this.dispatchAlert(alert);
    };
    this.guardian.on('warning', this.boundOnWarning);
    this.guardian.on('anomaly', this.boundOnAnomaly);
    this.guardian.on('trend', this.boundOnTrend);
    this.guardian.on('protectionActivated', this.boundOnProtectionActivated);

    this.isRunning = true;
  }

  /**
   * Stop listening and clean up all state.
   */
  stop(): void {
    if (!this.isRunning) {
      return;
    }

    if (this.boundOnWarning) {
      this.guardian.off('warning', this.boundOnWarning);
    }
    if (this.boundOnAnomaly) {
      this.guardian.off('anomaly', this.boundOnAnomaly);
    }
    if (this.boundOnTrend) {
      this.guardian.off('trend', this.boundOnTrend);
    }
    if (this.boundOnProtectionActivated) {
      this.guardian.off('protectionActivated', this.boundOnProtectionActivated);
    }
    this.boundOnWarning = null;
    this.boundOnAnomaly = null;
    this.boundOnTrend = null;
    this.boundOnProtectionActivated = null;
    this.cooldownMap.clear();
    this.isRunning = false;
  }
  async dispatchAlert(alert: AlertPayload): Promise<void> {
    const lastFired = this.cooldownMap.get(alert.type);
    if (lastFired && Date.now() - lastFired < this.config.cooldownMs) {
      return;
    }
    this.cooldownMap.set(alert.type, Date.now());
    this.alertHistory.push(alert);
    if (this.alertHistory.length > MAX_ALERT_HISTORY) {
      this.alertHistory.shift();
    }
    const deliveryPromises: Promise<void>[] = [];

    for (const channel of this.channels.values()) {
      if (!channel.matchSeverity(alert.severity)) {
        continue;
      }

      const promise = channel
        .send(alert)
        .then((result: AlertDeliveryResult) => {
          if (result.success) {
            this.emit('alertSent', result);
          } else {
            this.emit('alertFailed', result);
          }
        })
        .catch((error: Error) => {
          this.emit('alertFailed', {
            channel: channel.name,
            success: false,
            error: error.message,
          });
        });

      deliveryPromises.push(promise);
    }
    await Promise.allSettled(deliveryPromises);
  }

  addChannel(config: AlertChannelConfig): void {
    const channel = createChannel(config);
    if (this.channels.has(channel.name)) {
      throw new Error(`Alert channel "${channel.name}" is already registered`);
    }
    this.channels.set(channel.name, channel);
  }

  removeChannel(name: string): void {
    this.channels.delete(name);
  }

  /**
   * Send a test alert to a specific channel to verify connectivity.
   * Useful during initial setup or health checks.
   */
  async testChannel(name: string): Promise<AlertDeliveryResult> {
    const channel = this.channels.get(name);
    if (!channel) {
      return {
        channel: name,
        success: false,
        error: `Channel "${name}" not found`,
      };
    }

    const testAlert: AlertPayload = {
      id: `test-${Date.now()}`,
      type: 'test',
      severity: 'low',
      title: 'Test Alert',
      message:
        'This is a test alert from Node Runtime Guardian to verify channel connectivity.',
      timestamp: Date.now(),
    };

    return channel.send(testAlert);
  }
  getAlertHistory(): AlertPayload[] {
    return [...this.alertHistory];
  }

  getChannelCount(): number {
    return this.channels.size;
  }

  getIsRunning(): boolean {
    return this.isRunning;
  }

  private createAlertPayload(
    type: string,
    severity: AlertSeverity,
    title: string,
    message: string,
    metrics?: unknown
  ): AlertPayload {
    return {
      id: `${type}-${Date.now()}`,
      type,
      severity,
      title,
      message,
      metrics,
      timestamp: Date.now(),
    };
  }

  private formatWarningTitle(type: string): string {
    const titles: Record<string, string> = {
      eventLoopBlocked: 'Event Loop Blocked',
      memoryLimit: 'Memory Limit Exceeded',
      memoryDrift: 'Memory Drift Detected',
      gcPressure: 'GC Pressure Warning',
      threadPoolSaturated: 'Thread Pool Saturated',
    };
    return titles[type] ?? `Warning: ${type}`;
  }

  private formatAnomalyTitle(type: string): string {
    const titles: Record<string, string> = {
      eventLoopSpike: 'Event Loop Spike Detected',
      memorySpike: 'Memory Spike Detected',
    };
    return titles[type] ?? `Anomaly: ${type}`;
  }

  private formatTrendTitle(type: string): string {
    const titles: Record<string, string> = {
      increasingEventLoopDelay: 'Event Loop Delay Trending Up',
      increasingMemory: 'Memory Usage Trending Up',
      increasingGCPressure: 'GC Pressure Trending Up',
    };
    return titles[type] ?? `Trend: ${type}`;
  }
}
