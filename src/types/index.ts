import { AlertingConfig } from '../alerting/AlertManager';
import { RuntimeMetrics } from './metrics';

/**
 * Guardian configuration
 */
export interface GuardianConfig {
  eventLoop?: EventLoopConfig;
  memory?: MemoryConfig;
  gc?: GCConfig;
  threadPool?: ThreadPoolConfig;
  protection?: ProtectionConfig;
  metricsServer?: MetricsServerConfig;
  workerPool?: WorkerPoolConfig;
  alerting?: AlertingConfig;
}

/**
 * Event loop monitoring configuration
 */
export interface EventLoopConfig {
  enabled?: boolean;
  thresholdMs?: number;
  intervalMs?: number;
}

/**
 * Memory monitoring configuration
 */
export interface MemoryConfig {
  enabled?: boolean;
  rssLimit?: number;
  heapLimit?: number;
  externalLimit?: number;
  driftDetectionEnabled?: boolean;
  driftThreshold?: number;
}

/**
 * GC monitoring configuration
 */
export interface GCConfig {
  enabled?: boolean;
  pressureThreshold?: number;
}

/**
 * Thread pool monitoring configuration
 */
export interface ThreadPoolConfig {
  enabled?: boolean;
  saturationThreshold?: number;
}

/**
 * Protection layer configuration
 */
export interface ProtectionConfig {
  enabled?: boolean;
  loadShedding?: LoadSheddingConfig;
}

/**
 * Load shedding configuration
 */
export interface LoadSheddingConfig {
  enabled?: boolean;
  eventLoopThreshold?: number;
  memoryThreshold?: number;
  responseCode?: number;
  responseMessage?: string;
}

/**
 * Metrics server configuration
 */
export interface MetricsServerConfig {
  enabled?: boolean;
  port?: number;
  path?: string;
}

/**
 * Worker pool configuration
 */
export interface WorkerPoolConfig {
  enabled?: boolean;
  poolSize?: number;
  maxQueueSize?: number;
}

/**
 * Guardian events
 */
export type GuardianEvent =
  | 'metric'
  | 'warning'
  | 'error'
  | 'eventLoopBlocked'
  | 'memoryDrift'
  | 'gcPressure'
  | 'threadPoolSaturated'
  | 'alertSent'
  | 'alertFailed';

/**
 * Event data for warnings
 */
export interface WarningEvent {
  type: string;
  message: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  metrics: RuntimeMetrics;
  timestamp: number;
}

/**
 * Event data for errors
 */
export interface ErrorEvent {
  type: string;
  message: string;
  error?: Error;
  timestamp: number;
}

// Re-export metrics types
export * from './metrics';
