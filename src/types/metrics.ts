/**
 * Runtime metrics collected by the Guardian
 */
export interface RuntimeMetrics {
  eventLoopDelay: EventLoopMetrics;
  memory: MemoryMetrics;
  gc: GCMetrics;
  threadPool: ThreadPoolMetrics;
  cpu: CPUMetrics;
  activeRequests: number;
  timestamp: number;
}

/**
 * Event loop delay metrics
 */
export interface EventLoopMetrics {
  mean: number;
  max: number;
  min: number;
  p50: number;
  p95: number;
  p99: number;
}

/**
 * Memory metrics
 */
export interface MemoryMetrics {
  heapUsed: number;
  heapTotal: number;
  rss: number;
  external: number;
  arrayBuffers: number;
}

/**
 * GC metrics
 */
export interface GCMetrics {
  estimatedCycles: number;
  minorGCCount: number;
  majorGCCount: number;
  gcPressure: number; // 0-1 scale
}

/**
 * Thread pool metrics (inferred)
 */
export interface ThreadPoolMetrics {
  saturationLevel: number; // 0-1 scale
  estimatedQueueSize: number;
  avgLatency: number;
}

/**
 * CPU usage metrics
 */
export interface CPUMetrics {
  user: number;
  system: number;
}

/**
 * Memory drift pattern
 */
export interface MemoryDrift {
  rssGrowthRate: number;
  heapGrowthRate: number;
  externalGrowthRate: number;
  isLeakSuspected: boolean;
}
