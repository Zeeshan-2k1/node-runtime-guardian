# Usage Guide

## Table of Contents

- [Project Philosophy](#project-philosophy)
- [Quick Start](#quick-start)
- [Configuration Examples](#configuration-examples)
- [Usage Patterns](#usage-patterns)
- [Integration Examples](#integration-examples)
- [Alerting](#alerting)
- [Best Practices](#best-practices)
- [Troubleshooting](#troubleshooting)

## Project Philosophy

### The Problem We're Solving

Node Runtime Guardian was born from a fundamental gap in the Node.js ecosystem: **there's no lightweight, runtime-first protection engine that provides deep visibility into Node.js internals without requiring enterprise APM tools**.

### Core Principles

1. **Runtime-First Monitoring**: Unlike infrastructure monitoring tools that watch from the outside, Guardian operates inside the Node.js runtime, providing developer-focused diagnostics.

2. **Zero Dependencies**: Uses only Node.js built-in modules (`perf_hooks`, `events`, `crypto`, `worker_threads`, `http`). This ensures:
   - No version conflicts
   - Minimal bundle size
   - Fast installation
   - Production reliability

3. **Proactive Protection**: Not just monitoring—Guardian can actively protect your application through load shedding when thresholds are exceeded, preventing cascading failures.

4. **Developer Experience**: TypeScript-first, event-driven architecture that integrates seamlessly into existing applications.

### Why This Matters

Modern Node.js applications face unique challenges:

- **Event Loop Blocking**: Synchronous CPU operations can block the entire event loop
- **Thread Pool Saturation**: Crypto, fs, and zlib operations can saturate the thread pool
- **Memory Leaks**: Both JavaScript heap leaks and native memory leaks (Buffers, external memory)
- **GC Pressure**: Frequent garbage collection causes latency spikes
- **Backpressure Issues**: Improper stream handling leads to memory buildup

Most developers discover these issues **after** production failures. Guardian provides real-time detection and optional auto-protection.

## Quick Start

### Minimal Setup

```typescript
import { Guardian } from 'node-runtime-guardian';

const guardian = new Guardian();
guardian.start();

guardian.on('warning', (warning) => {
  console.error('⚠️', warning.message);
});
```

### Recommended Production Setup

```typescript
import { Guardian } from 'node-runtime-guardian';

const guardian = new Guardian({
  eventLoop: {
    thresholdMs: 100, // Warn if event loop delay > 100ms
    intervalMs: 1000, // Check every second
  },
  memory: {
    rssLimit: 512 * 1024 * 1024, // 512MB RSS limit
    driftDetectionEnabled: true, // Detect memory leaks
  },
  protection: {
    enabled: true,
    loadShedding: {
      enabled: true,
      eventLoopThreshold: 200, // Reject requests if delay > 200ms
      memoryThreshold: 0.9, // Reject if memory > 90% of heap
    },
  },
  metricsServer: {
    enabled: true,
    port: 9090,
  },
});

guardian.start();
```

## Configuration Examples

### 1. Development/Testing Configuration

**Use Case**: Local development with verbose logging

```typescript
const guardian = new Guardian({
  eventLoop: {
    enabled: true,
    thresholdMs: 50, // Lower threshold for dev
    intervalMs: 500, // More frequent checks
  },
  memory: {
    enabled: true,
    driftDetectionEnabled: true,
    driftThreshold: 0.05, // More sensitive to drift
  },
  gc: {
    enabled: true,
    pressureThreshold: 0.5, // Lower threshold
  },
  threadPool: {
    enabled: true,
    saturationThreshold: 0.6,
  },
  protection: {
    enabled: false, // Disable protection in dev
  },
  metricsServer: {
    enabled: true,
    port: 9090,
  },
});

guardian.start();

// Log all events for debugging
guardian.on('metric', (metrics) => {
  console.log('📊 Metrics:', {
    eventLoop: metrics.eventLoopDelay.mean.toFixed(2) + 'ms',
    memory: (metrics.memory.heapUsed / 1024 / 1024).toFixed(2) + 'MB',
    health: (metrics.healthScore * 100).toFixed(0) + '%',
  });
});

guardian.on('warning', (warning) => {
  console.warn('⚠️', warning.type, ':', warning.message);
});

guardian.on('anomaly', (anomaly) => {
  console.error('🚨 Anomaly:', anomaly.message);
});
```

### 2. Production API Server Configuration

**Use Case**: High-traffic API with load shedding

```typescript
const guardian = new Guardian({
  eventLoop: {
    enabled: true,
    thresholdMs: 100,
    intervalMs: 1000,
  },
  memory: {
    enabled: true,
    rssLimit: 1024 * 1024 * 1024, // 1GB limit
    heapLimit: 512 * 1024 * 1024, // 512MB heap limit
    driftDetectionEnabled: true,
  },
  gc: {
    enabled: true,
    pressureThreshold: 0.7,
  },
  threadPool: {
    enabled: true,
    saturationThreshold: 0.8,
  },
  protection: {
    enabled: true,
    loadShedding: {
      enabled: true,
      eventLoopThreshold: 200, // Aggressive protection
      memoryThreshold: 0.85, // Start shedding at 85%
      responseCode: 503,
      responseMessage: 'Service temporarily overloaded',
    },
  },
  metricsServer: {
    enabled: true,
    port: 9090,
    path: '/internal/metrics', // Use internal path
  },
});

guardian.start();

// Production logging (send to your logging service)
guardian.on('warning', (warning) => {
  // Send to your logging service (e.g., Winston, Pino, etc.)
  logger.warn('Guardian warning', {
    type: warning.type,
    message: warning.message,
    severity: warning.severity,
    metrics: warning.metrics,
  });
});

guardian.on('protectionActivated', (data) => {
  // Alert your monitoring system
  alertingService.sendAlert({
    level: 'critical',
    message: `Load shedding activated: ${data.reason}`,
  });
});
```

### 3. Memory-Sensitive Application

**Use Case**: Application with strict memory constraints

```typescript
const guardian = new Guardian({
  eventLoop: {
    enabled: true,
    thresholdMs: 150,
  },
  memory: {
    enabled: true,
    rssLimit: 256 * 1024 * 1024, // 256MB strict limit
    heapLimit: 128 * 1024 * 1024, // 128MB heap limit
    externalLimit: 50 * 1024 * 1024, // 50MB external limit
    driftDetectionEnabled: true,
    driftThreshold: 0.1, // 10% growth triggers warning
  },
  gc: {
    enabled: true,
    pressureThreshold: 0.6, // Lower threshold for GC
  },
  protection: {
    enabled: true,
    loadShedding: {
      enabled: true,
      eventLoopThreshold: 300,
      memoryThreshold: 0.8, // Aggressive memory protection
      responseCode: 503,
    },
  },
});

guardian.start();

guardian.on('memoryDrift', (warning) => {
  // Immediate action on memory drift
  console.error('🚨 Memory leak suspected!', warning.message);
  // Could trigger heap dump, restart, etc.
});
```

### 4. CPU-Intensive Application

**Use Case**: Application doing heavy computation

```typescript
const guardian = new Guardian({
  eventLoop: {
    enabled: true,
    thresholdMs: 200, // Higher threshold for CPU work
    intervalMs: 2000, // Less frequent checks
  },
  memory: {
    enabled: true,
    driftDetectionEnabled: true,
  },
  gc: {
    enabled: true,
    pressureThreshold: 0.8, // Higher GC pressure expected
  },
  threadPool: {
    enabled: true,
    saturationThreshold: 0.7,
  },
  protection: {
    enabled: true,
    loadShedding: {
      enabled: true,
      eventLoopThreshold: 500, // Higher threshold before shedding
      memoryThreshold: 0.95, // Only shed at very high memory
    },
  },
});

guardian.start();
```

### 5. Monitoring-Only Configuration

**Use Case**: Just want visibility, no protection

```typescript
const guardian = new Guardian({
  eventLoop: { enabled: true },
  memory: { enabled: true, driftDetectionEnabled: true },
  gc: { enabled: true },
  threadPool: { enabled: true },
  protection: {
    enabled: false, // No load shedding
  },
  metricsServer: {
    enabled: true,
    port: 9090,
  },
});

guardian.start();

// Just observe and log
guardian.on('warning', (warning) => {
  console.log('Observation:', warning.message);
});
```

## Usage Patterns

### Pattern 1: Express.js Middleware Integration

```typescript
import express from 'express';
import { Guardian } from 'node-runtime-guardian';

const app = express();
const guardian = new Guardian({
  protection: {
    enabled: true,
    loadShedding: {
      enabled: true,
      eventLoopThreshold: 200,
    },
  },
});

guardian.start();

// Request tracking middleware
app.use((req, res, next) => {
  guardian.trackRequest();

  // Check if we should reject this request
  if (guardian.shouldRejectRequest()) {
    const response = guardian.getRejectionResponse();
    guardian.trackRequestComplete();
    return res.status(response.statusCode).json({
      error: response.message,
      retryAfter: 5, // Suggest retry after 5 seconds
    });
  }

  // Track request completion
  res.on('finish', () => {
    guardian.trackRequestComplete();
  });

  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  const metrics = guardian.getMetrics();
  const healthScore = guardian.getHealthScore();

  if (healthScore > 0.7) {
    res.json({
      status: 'healthy',
      healthScore,
      metrics: {
        eventLoopDelay: metrics.eventLoopDelay.mean,
        memoryUsage: metrics.memory.heapUsed / metrics.memory.heapTotal,
      },
    });
  } else {
    res.status(503).json({
      status: 'degraded',
      healthScore,
    });
  }
});

app.listen(3000);
```

### Pattern 2: Fastify Integration

```typescript
import Fastify from 'fastify';
import { Guardian } from 'node-runtime-guardian';

const fastify = Fastify();
const guardian = new Guardian({
  protection: { enabled: true },
});

guardian.start();

// Add hook for request tracking
fastify.addHook('onRequest', async (request, reply) => {
  guardian.trackRequest();

  if (guardian.shouldRejectRequest()) {
    const response = guardian.getRejectionResponse();
    guardian.trackRequestComplete();
    return reply.code(response.statusCode).send({ error: response.message });
  }
});

fastify.addHook('onResponse', async (request, reply) => {
  guardian.trackRequestComplete();
});

// Health check route
fastify.get('/health', async () => {
  return {
    status: 'ok',
    healthScore: guardian.getHealthScore(),
    metrics: guardian.getMetrics(),
  };
});

fastify.listen({ port: 3000 });
```

### Pattern 3: Koa.js Integration

```typescript
import Koa from 'koa';
import { Guardian } from 'node-runtime-guardian';

const app = new Koa();
const guardian = new Guardian({
  protection: { enabled: true },
});

guardian.start();

// Middleware for request tracking
app.use(async (ctx, next) => {
  guardian.trackRequest();

  if (guardian.shouldRejectRequest()) {
    const response = guardian.getRejectionResponse();
    guardian.trackRequestComplete();
    ctx.status = response.statusCode;
    ctx.body = { error: response.message };
    return;
  }

  try {
    await next();
  } finally {
    guardian.trackRequestComplete();
  }
});

app.listen(3000);
```

### Pattern 4: Background Job Monitoring

```typescript
import { Guardian } from 'node-runtime-guardian';

const guardian = new Guardian({
  eventLoop: { thresholdMs: 100 },
  memory: { driftDetectionEnabled: true },
  gc: { pressureThreshold: 0.7 },
});

guardian.start();

// Monitor background jobs
async function processJob(jobData: any) {
  const startMetrics = guardian.getMetrics();

  try {
    // Your job processing logic
    await heavyComputation(jobData);
  } catch (error) {
    // Check if job failed due to resource constraints
    const endMetrics = guardian.getMetrics();
    if (endMetrics.eventLoopDelay.mean > 200) {
      console.error('Job may have failed due to event loop blocking');
    }
    throw error;
  }
}

// Listen for warnings during job execution
guardian.on('warning', (warning) => {
  if (warning.type === 'eventLoopBlocked') {
    // Pause job processing
    pauseJobQueue();
  }
});
```

### Pattern 5: Microservices Health Reporting

```typescript
import { Guardian, MetricsServer } from 'node-runtime-guardian';

const guardian = new Guardian({
  eventLoop: { enabled: true },
  memory: { enabled: true },
  gc: { enabled: true },
  threadPool: { enabled: true },
  metricsServer: {
    enabled: true,
    port: 9090,
    path: '/metrics',
  },
});

guardian.start();

// Expose metrics for service mesh or monitoring
const metricsServer = new MetricsServer(guardian, {
  port: 9090,
  path: '/metrics',
});

metricsServer.start();

// Periodic health reporting to central system
setInterval(async () => {
  const metrics = guardian.getMetrics();
  const healthScore = guardian.getHealthScore();

  await reportToCentralSystem({
    service: 'my-service',
    healthScore,
    metrics: {
      eventLoopDelay: metrics.eventLoopDelay.mean,
      memoryUsage: metrics.memory.heapUsed / metrics.memory.heapTotal,
      gcPressure: metrics.gc.gcPressure,
    },
    timestamp: Date.now(),
  });
}, 30000); // Every 30 seconds
```

## Integration Examples

### Example 1: Full-Featured Express App

```typescript
import express from 'express';
import { Guardian, MetricsServer } from 'node-runtime-guardian';

const app = express();
const guardian = new Guardian({
  eventLoop: {
    thresholdMs: 100,
    intervalMs: 1000,
  },
  memory: {
    rssLimit: 512 * 1024 * 1024,
    driftDetectionEnabled: true,
  },
  gc: {
    pressureThreshold: 0.7,
  },
  threadPool: {
    saturationThreshold: 0.8,
  },
  protection: {
    enabled: true,
    loadShedding: {
      enabled: true,
      eventLoopThreshold: 200,
      memoryThreshold: 0.9,
    },
  },
  metricsServer: {
    enabled: true,
    port: 9090,
  },
});

guardian.start();

// Setup metrics server
const metricsServer = new MetricsServer(guardian);
metricsServer.start();

// Request tracking middleware
app.use((req, res, next) => {
  guardian.trackRequest();

  if (guardian.shouldRejectRequest()) {
    const response = guardian.getRejectionResponse();
    guardian.trackRequestComplete();
    return res.status(response.statusCode).json({
      error: response.message,
    });
  }

  res.on('finish', () => guardian.trackRequestComplete());
  next();
});

// Event listeners
guardian.on('warning', (warning) => {
  console.warn(`[Guardian] ${warning.type}: ${warning.message}`);
});

guardian.on('protectionActivated', (data) => {
  console.error(`[Guardian] Protection activated: ${data.reason}`);
  // Send alert to monitoring system
});

guardian.on('protectionDeactivated', () => {
  console.log('[Guardian] Protection deactivated');
});

// Health endpoint
app.get('/health', (req, res) => {
  const healthScore = guardian.getHealthScore();
  res.json({
    status: healthScore > 0.7 ? 'healthy' : 'degraded',
    healthScore,
    protectionActive: guardian.isProtectionActive(),
  });
});

// Your routes
app.get('/api/data', (req, res) => {
  res.json({ data: 'Hello World' });
});

app.listen(3000, () => {
  console.log('Server running on port 3000');
  console.log('Metrics available at http://localhost:9090/guardian/metrics');
});
```

### Example 2: Worker Thread Pool Usage

```typescript
import { WorkerPool } from 'node-runtime-guardian';
import { join } from 'path';

// Create worker pool for CPU-intensive tasks
const workerPool = new WorkerPool(join(__dirname, 'worker.js'), {
  poolSize: 4, // 4 worker threads
  maxQueueSize: 100, // Max 100 queued tasks
});

// Process tasks
async function processData(data: any[]) {
  const results = await Promise.all(data.map((item) => workerPool.run(item)));
  return results;
}

// Monitor pool health
setInterval(() => {
  const stats = workerPool.getStats();
  console.log('Worker Pool Stats:', {
    activeTasks: stats.activeTasks,
    queueSize: stats.queueSize,
    availableWorkers: stats.availableWorkers,
  });

  if (stats.queueSize > 50) {
    console.warn('Worker pool queue is getting full!');
  }
}, 5000);

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('Shutting down worker pool...');
  await workerPool.shutdown();
  process.exit(0);
});
```

## Best Practices

### 1. Configuration Tuning

**Event Loop Thresholds:**

- **Development**: 50-100ms (catch issues early)
- **Production**: 100-200ms (balance between detection and false positives)
- **CPU-intensive apps**: 200-500ms (higher tolerance)

**Memory Limits:**

- Set `rssLimit` based on your container/server limits
- Set `heapLimit` to ~50-70% of available memory
- Enable `driftDetectionEnabled` in production

**Protection Thresholds:**

- Set `eventLoopThreshold` for load shedding higher than warning threshold
- Start shedding at 80-90% memory usage
- Monitor and adjust based on your traffic patterns

### 2. Event Handling

```typescript
// ✅ Good: Handle all relevant events
guardian.on('warning', handleWarning);
guardian.on('protectionActivated', handleProtection);
guardian.on('anomaly', handleAnomaly);

// ❌ Bad: Ignoring events
guardian.start(); // No event handlers
```

### 3. Request Tracking

```typescript
// ✅ Good: Always track requests
app.use((req, res, next) => {
  guardian.trackRequest();
  res.on('finish', () => guardian.trackRequestComplete());
  next();
});

// ❌ Bad: Forgetting to track
app.use((req, res, next) => {
  // Missing tracking
  next();
});
```

### 4. Metrics Collection

```typescript
// ✅ Good: Periodic metrics collection
setInterval(() => {
  const metrics = guardian.getMetrics();
  sendToMonitoring(metrics);
}, 60000); // Every minute

// ❌ Bad: Polling too frequently
setInterval(() => {
  guardian.getMetrics(); // Too frequent, adds overhead
}, 100);
```

### 5. Error Handling

```typescript
// ✅ Good: Handle errors gracefully
guardian.on('error', (error) => {
  logger.error('Guardian error', error);
  // Don't crash the app
});

// ❌ Bad: Letting errors crash the app
guardian.on('error', (error) => {
  throw error; // Crashes the app
});
```

## Troubleshooting

### Issue: Too Many Warnings

**Symptoms**: Constant warning events

**Solutions**:

1. Increase thresholds to match your application's normal behavior
2. Check if warnings are legitimate (real performance issues)
3. Adjust `intervalMs` to check less frequently

```typescript
// Increase thresholds
const guardian = new Guardian({
  eventLoop: {
    thresholdMs: 200, // Was 100
  },
  memory: {
    driftThreshold: 0.2, // Was 0.1
  },
});
```

### Issue: Protection Too Aggressive

**Symptoms**: Requests being rejected too often

**Solutions**:

1. Increase load shedding thresholds
2. Check if thresholds are appropriate for your workload
3. Monitor `protectionActivated` events to understand triggers

```typescript
// Less aggressive protection
const guardian = new Guardian({
  protection: {
    loadShedding: {
      eventLoopThreshold: 500, // Was 200
      memoryThreshold: 0.95, // Was 0.9
    },
  },
});
```

### Issue: High Overhead

**Symptoms**: Guardian itself using too much CPU

**Solutions**:

1. Increase `intervalMs` for monitors
2. Disable monitors you don't need
3. Reduce metrics history size

```typescript
// Reduce overhead
const guardian = new Guardian({
  eventLoop: {
    intervalMs: 5000, // Check every 5 seconds instead of 1
  },
  gc: {
    enabled: false, // Disable if not needed
  },
});
```

### Issue: Memory Leaks Not Detected

**Symptoms**: Memory growing but no warnings

**Solutions**:

1. Ensure `driftDetectionEnabled` is true
2. Lower `driftThreshold` for more sensitivity
3. Check if leak is in external memory (Buffers) vs heap

```typescript
// More sensitive detection
const guardian = new Guardian({
  memory: {
    driftDetectionEnabled: true,
    driftThreshold: 0.05, // More sensitive (was 0.1)
  },
});
```

## Advanced Topics

### Custom Health Scoring

```typescript
const guardian = new Guardian();
guardian.start();

// Override health score calculation
const customHealthScore = () => {
  const metrics = guardian.getMetrics();
  const heuristic = guardian.getHeuristicEngine();
  const baseScore = heuristic.getHealthScore();

  // Custom logic
  if (metrics.activeRequests > 1000) {
    return baseScore * 0.8; // Penalize high request count
  }

  return baseScore;
};
```

### Integration with APM Tools

```typescript
import { Guardian } from 'node-runtime-guardian';
import * as apm from 'elastic-apm-node';

const guardian = new Guardian();
guardian.start();

guardian.on('warning', (warning) => {
  // Send to APM
  apm.captureError(new Error(warning.message), {
    custom: {
      type: warning.type,
      severity: warning.severity,
      metrics: warning.metrics,
    },
  });
});

guardian.on('anomaly', (anomaly) => {
  apm.setTransactionName(`Anomaly: ${anomaly.type}`);
  apm.addLabels({
    anomalyType: anomaly.type,
  });
});
```

### Custom Metrics Export

```typescript
import { Guardian } from 'node-runtime-guardian';
import { writeFileSync } from 'fs';

const guardian = new Guardian();
guardian.start();

// Export to Prometheus format
guardian.on('metric', (metrics) => {
  const prometheusMetrics = `
# HELP node_event_loop_delay_ms Event loop delay in milliseconds
# TYPE node_event_loop_delay_ms gauge
node_event_loop_delay_ms ${metrics.eventLoopDelay.mean}

# HELP node_memory_heap_used_bytes Heap memory used in bytes
# TYPE node_memory_heap_used_bytes gauge
node_memory_heap_used_bytes ${metrics.memory.heapUsed}

# HELP node_guardian_health_score Health score (0-1)
# TYPE node_guardian_health_score gauge
node_guardian_health_score ${guardian.getHealthScore()}
  `.trim();

  // Write to file or send to Prometheus
  writeFileSync('/tmp/metrics.prom', prometheusMetrics);
});
```

---

## Alerting

Guardian can push notifications to external systems when runtime issues are detected. Alerts are dispatched on `warning`, `anomaly`, `trend`, and `protectionActivated` events.

### Configuration

```typescript
const guardian = new Guardian({
  alerting: {
    enabled: true,
    cooldownMs: 60000, // suppress duplicate alert types for 60s
    channels: [
      {
        type: 'slack',
        webhookUrl: 'https://hooks.slack.com/services/T.../B.../xxx',
        channel: '#ops-alerts',
        username: 'Runtime Guardian',
        severityFilter: ['high', 'critical'],
      },
      {
        type: 'pagerduty',
        routingKey: 'your-events-api-v2-integration-key',
        severityFilter: ['critical'],
      },
      {
        type: 'webhook',
        url: 'https://your-api.com/hooks/guardian',
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
      },
    ],
  },
});
```

### Channel Types

**Webhook** — Posts the raw `AlertPayload` as JSON to any URL.

| Option           | Type                     | Default     | Description                   |
| ---------------- | ------------------------ | ----------- | ----------------------------- |
| `url`            | `string`                 | required    | Endpoint URL                  |
| `method`         | `'POST' \| 'PUT'`        | `'POST'`    | HTTP method                   |
| `headers`        | `Record<string, string>` | `undefined` | Custom headers                |
| `severityFilter` | `AlertSeverity[]`        | all         | Only send matching severities |

**Slack** — Formats alerts as color-coded attachments via Incoming Webhooks.

| Option           | Type              | Default         | Description                   |
| ---------------- | ----------------- | --------------- | ----------------------------- |
| `webhookUrl`     | `string`          | required        | Slack webhook URL             |
| `channel`        | `string`          | webhook default | Override channel              |
| `username`       | `string`          | webhook default | Override bot name             |
| `iconEmoji`      | `string`          | webhook default | Override bot icon             |
| `severityFilter` | `AlertSeverity[]` | all             | Only send matching severities |

Setup: Slack App → Incoming Webhooks → Add to channel → Copy URL.

**PagerDuty** — Triggers incidents via Events API v2 with dedup support.

| Option           | Type              | Default  | Description                   |
| ---------------- | ----------------- | -------- | ----------------------------- |
| `routingKey`     | `string`          | required | Events API v2 integration key |
| `severityFilter` | `AlertSeverity[]` | all      | Only send matching severities |

Setup: PagerDuty Service → Integrations → Events API v2 → Copy integration key.

Severity mapping: `low` → info, `medium` → warning, `high` → error, `critical` → critical.

### Cooldown

Cooldown is per alert type. If `cooldownMs` is 60000 and an `eventLoopBlocked` alert fires, another `eventLoopBlocked` alert is suppressed for 60 seconds. Other alert types (e.g., `memorySpike`) are unaffected.

### Runtime Channel Management

```typescript
const manager = guardian.getAlertManager();

// Add a channel at runtime
manager?.addChannel({
  type: 'webhook',
  name: 'backup-hook',
  url: 'https://backup.example.com/alerts',
});

// Remove a channel
manager?.removeChannel('backup-hook');

// Test connectivity
const result = await manager?.testChannel('Slack');
console.log(result); // { channel: 'Slack', success: true, statusCode: 200 }
```

### Alert History

```typescript
const history = guardian.getAlertManager()?.getAlertHistory();
// Returns the last 100 dispatched AlertPayload objects
```

### Observability

```typescript
const manager = guardian.getAlertManager();

manager?.on('alertSent', (result) => {
  console.log('Delivered:', result.channel, result.statusCode);
});

manager?.on('alertFailed', (result) => {
  console.error('Failed:', result.channel, result.error);
});
```

### Alert Payload Format

Every alert delivered to webhooks has this shape:

```json
{
  "id": "eventLoopBlocked-1704067200000",
  "type": "eventLoopBlocked",
  "severity": "high",
  "title": "Event Loop Blocked",
  "message": "Event loop delay exceeded threshold: 150ms > 100ms",
  "metrics": { ... },
  "timestamp": 1704067200000
}
```

---

## Summary

Node Runtime Guardian provides:

1. **Deep Visibility**: Monitor event loop, memory, GC, and thread pool
2. **Proactive Protection**: Load shedding to prevent cascading failures
3. **Zero Dependencies**: Uses only Node.js built-ins
4. **Type-Safe**: Full TypeScript support
5. **Event-Driven**: Integrate easily with any Node.js application

Start with the basic configuration and tune thresholds based on your application's behavior. Monitor the metrics and adjust as needed.
