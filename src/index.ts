/**
 * Node Runtime Guardian
 * Production-grade runtime health and protection engine for Node.js applications
 */

// Main Guardian class
export { Guardian } from './core/Guardian';

// Core monitors
export { EventLoopMonitor } from './core/EventLoopMonitor';
export { MemoryMonitor } from './core/MemoryMonitor';
export { ThreadPoolMonitor } from './core/ThreadPoolMonitor';
export { GCMonitor } from './core/GCMonitor';

// Heuristic and protection
export { HeuristicEngine } from './core/HeuristicEngine';
export { ProtectionLayer } from './core/ProtectionLayer';

// Plugin system
export { GuardianPlugin, PluginRegistry } from './plugins';

// Worker pool
export { WorkerPool } from './worker/WorkerPool';

// Metrics server
export { MetricsServer } from './server/MetricsServer';

export {
  AlertManager,
  WebhookChannel,
  SlackChannel,
  PagerDutyChannel,
} from './alerting';

// Types
export * from './types';

// Default export for convenience
import { Guardian } from './core/Guardian';
export default Guardian;
