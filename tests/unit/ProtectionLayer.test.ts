import { ProtectionLayer } from '../../src/core/ProtectionLayer';
import { RuntimeMetrics } from '../../src/types';

describe('ProtectionLayer', () => {
  let protection: ProtectionLayer;

  beforeEach(() => {
    protection = new ProtectionLayer({
      enabled: true,
      loadShedding: {
        enabled: true,
        eventLoopThreshold: 200,
        memoryThreshold: 0.9,
        responseCode: 503,
        responseMessage: 'Service temporarily unavailable',
      },
    });
  });

  test('should evaluate protection based on event loop delay', () => {
    const metrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 250,
        max: 300,
        min: 0,
        p50: 250,
        p95: 280,
        p99: 290,
      },
      memory: {
        heapUsed: 50,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    const shouldProtect = protection.evaluateProtection(metrics);
    expect(shouldProtect).toBe(true);
    expect(protection.isActive()).toBe(true);
  });

  test('should evaluate protection based on memory threshold', () => {
    const metrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 10,
        max: 20,
        min: 0,
        p50: 10,
        p95: 15,
        p99: 18,
      },
      memory: {
        heapUsed: 95,
        heapTotal: 100,
        rss: 200,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    const shouldProtect = protection.evaluateProtection(metrics);
    expect(shouldProtect).toBe(true);
    expect(protection.isActive()).toBe(true);
  });

  test('should not protect when metrics are normal', () => {
    const metrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 10,
        max: 20,
        min: 0,
        p50: 10,
        p95: 15,
        p99: 18,
      },
      memory: {
        heapUsed: 50,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    const shouldProtect = protection.evaluateProtection(metrics);
    expect(shouldProtect).toBe(false);
    expect(protection.isActive()).toBe(false);
  });

  test('should not protect when disabled', () => {
    const disabledProtection = new ProtectionLayer({
      enabled: false,
    });

    const metrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 250,
        max: 300,
        min: 0,
        p50: 250,
        p95: 280,
        p99: 290,
      },
      memory: {
        heapUsed: 50,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    const shouldProtect = disabledProtection.evaluateProtection(metrics);
    expect(shouldProtect).toBe(false);
  });

  test('should check if request should be rejected', () => {
    const metrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 250,
        max: 300,
        min: 0,
        p50: 250,
        p95: 280,
        p99: 290,
      },
      memory: {
        heapUsed: 50,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    protection.evaluateProtection(metrics);
    const shouldReject = protection.shouldRejectRequest(metrics);
    expect(typeof shouldReject).toBe('boolean');
  });

  test('should get rejection response', () => {
    const response = protection.getRejectionResponse();
    expect(response).toHaveProperty('statusCode');
    expect(response).toHaveProperty('message');
    expect(response.statusCode).toBe(503);
    expect(response.message).toBe('Service temporarily unavailable');
  });

  test('should track active requests', () => {
    expect(protection.getActiveRequests()).toBe(0);
    protection.incrementRequest();
    expect(protection.getActiveRequests()).toBe(1);
    protection.incrementRequest();
    expect(protection.getActiveRequests()).toBe(2);
    protection.decrementRequest();
    expect(protection.getActiveRequests()).toBe(1);
    protection.decrementRequest();
    expect(protection.getActiveRequests()).toBe(0);
  });

  test('should not go below zero for active requests', () => {
    protection.decrementRequest();
    expect(protection.getActiveRequests()).toBe(0);
  });

  test('should emit protectionActivated event', (done) => {
    protection.once('protectionActivated', (data) => {
      expect(data).toHaveProperty('reason');
      expect(data).toHaveProperty('metrics');
      done();
    });

    const metrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 250,
        max: 300,
        min: 0,
        p50: 250,
        p95: 280,
        p99: 290,
      },
      memory: {
        heapUsed: 50,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    protection.evaluateProtection(metrics);
  });

  test('should emit protectionDeactivated event', (done) => {
    // First activate protection
    const highMetrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 250,
        max: 300,
        min: 0,
        p50: 250,
        p95: 280,
        p99: 290,
      },
      memory: {
        heapUsed: 50,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    protection.evaluateProtection(highMetrics);

    // Then deactivate
    protection.once('protectionDeactivated', (data) => {
      expect(data).toHaveProperty('metrics');
      done();
    });

    const lowMetrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 10,
        max: 20,
        min: 0,
        p50: 10,
        p95: 15,
        p99: 18,
      },
      memory: {
        heapUsed: 50,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0,
      },
      threadPool: {
        saturationLevel: 0,
        estimatedQueueSize: 0,
        avgLatency: 0,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    protection.evaluateProtection(lowMetrics);
  });
});
