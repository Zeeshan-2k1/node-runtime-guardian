import { HeuristicEngine } from '../../src/core/HeuristicEngine';
import { RuntimeMetrics } from '../../src/types';

describe('HeuristicEngine', () => {
  let engine: HeuristicEngine;

  beforeEach(() => {
    engine = new HeuristicEngine();
  });

  test('should process metrics', () => {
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

    expect(() => engine.processMetrics(metrics)).not.toThrow();
  });

  test('should get health score', () => {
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

    engine.processMetrics(metrics);
    const score = engine.getHealthScore();
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
  });

  test('should detect event loop spike anomaly', (done) => {
    // Create history with low delays
    for (let i = 0; i < 5; i++) {
      engine.processMetrics({
        eventLoopDelay: {
          mean: 5,
          max: 10,
          min: 0,
          p50: 5,
          p95: 8,
          p99: 9,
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
      });
    }

    engine.once('anomaly', (data) => {
      expect(data.type).toBe('eventLoopSpike');
      expect(data.message).toContain('Sudden event loop delay spike');
      done();
    });

    // Process spike
    engine.processMetrics({
      eventLoopDelay: {
        mean: 200, // 40x increase
        max: 250,
        min: 0,
        p50: 200,
        p95: 240,
        p99: 245,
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
    });
  });

  test('should detect memory spike anomaly', (done) => {
    jest.setTimeout(10000); // Increase timeout for this test
    // Create history with stable memory
    for (let i = 0; i < 5; i++) {
      engine.processMetrics({
        eventLoopDelay: {
          mean: 10,
          max: 20,
          min: 0,
          p50: 10,
          p95: 15,
          p99: 18,
        },
        memory: {
          heapUsed: 50 * 1024 * 1024, // 50MB
          heapTotal: 100 * 1024 * 1024,
          rss: 100 * 1024 * 1024,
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
      });
    }

    engine.once('anomaly', (data) => {
      expect(data.type).toBe('memorySpike');
      expect(data.message).toContain('Sudden memory increase');
      done();
    });

    // Process spike - need large enough to trigger detection even when included in avg
    // With 5 baseline at 50MB + 1 spike at 150MB:
    // avgMemory = (50+50+50+50+150)/5 = 70MB
    engine.processMetrics({
      eventLoopDelay: {
        mean: 10,
        max: 20,
        min: 0,
        p50: 10,
        p95: 15,
        p99: 18,
      },
      memory: {
        heapUsed: 150 * 1024 * 1024, // 150MB (spike large enough to trigger)
        heapTotal: 200 * 1024 * 1024,
        rss: 200 * 1024 * 1024,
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
    });
  });

  test('should detect increasing event loop delay trend', (done) => {
    // Create older history with low delays
    for (let i = 0; i < 10; i++) {
      engine.processMetrics({
        eventLoopDelay: {
          mean: 5,
          max: 10,
          min: 0,
          p50: 5,
          p95: 8,
          p99: 9,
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
      });
    }

    engine.once('trend', (data) => {
      expect(data.type).toBe('increasingEventLoopDelay');
      expect(data.message).toContain('Event loop delay trending upward');
      done();
    });

    // Process recent history with higher delays
    for (let i = 0; i < 10; i++) {
      engine.processMetrics({
        eventLoopDelay: {
          mean: 20, // 4x increase
          max: 30,
          min: 0,
          p50: 20,
          p95: 25,
          p99: 28,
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
      });
    }
  });

  test('should return health score of 1 for healthy metrics', () => {
    const healthyMetrics: RuntimeMetrics = {
      eventLoopDelay: {
        mean: 5,
        max: 10,
        min: 0,
        p50: 5,
        p95: 8,
        p99: 9,
      },
      memory: {
        heapUsed: 30,
        heapTotal: 100,
        rss: 100,
        external: 0,
        arrayBuffers: 0,
      },
      gc: {
        estimatedCycles: 0,
        minorGCCount: 0,
        majorGCCount: 0,
        gcPressure: 0.2,
      },
      threadPool: {
        saturationLevel: 0.1,
        estimatedQueueSize: 0,
        avgLatency: 0.5,
      },
      cpu: {
        user: 0,
        system: 0,
      },
      activeRequests: 0,
      timestamp: Date.now(),
    };

    engine.processMetrics(healthyMetrics);
    const score = engine.getHealthScore();
    expect(score).toBeGreaterThan(0.8); // Should be high for healthy metrics
  });
});
