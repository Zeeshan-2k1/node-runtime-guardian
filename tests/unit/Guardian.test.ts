import { Guardian } from '../../src/core/Guardian';
import { RuntimeMetrics } from '../../src/types';

describe('Guardian', () => {
  let guardian: Guardian;

  beforeEach(() => {
    guardian = new Guardian({
      eventLoop: { enabled: true, thresholdMs: 100 },
      memory: { enabled: true },
      gc: { enabled: true },
      threadPool: { enabled: true },
    });
  });

  afterEach(() => {
    guardian.stop();
  });

  test('should start and stop monitoring', () => {
    expect(() => guardian.start()).not.toThrow();
    expect(() => guardian.stop()).not.toThrow();
  });

  test('should not start twice', (done) => {
    let startedCount = 0;

    guardian.on('started', () => {
      startedCount++;
    });

    guardian.start();
    guardian.start(); // Try to start again

    // Verify only one 'started' event was emitted
    setTimeout(() => {
      expect(startedCount).toBe(1);
      guardian.stop();
      done();
    }, 100);
  });

  test('should not stop if not running', () => {
    expect(() => guardian.stop()).not.toThrow();
  });

  test('should get aggregated metrics', () => {
    guardian.start();
    const metrics = guardian.getMetrics();
    expect(metrics).toHaveProperty('eventLoopDelay');
    expect(metrics).toHaveProperty('memory');
    expect(metrics).toHaveProperty('gc');
    expect(metrics).toHaveProperty('threadPool');
    expect(metrics).toHaveProperty('cpu');
    expect(metrics).toHaveProperty('activeRequests');
    expect(metrics).toHaveProperty('timestamp');
    guardian.stop();
  });

  test('should get health score', () => {
    guardian.start();
    const score = guardian.getHealthScore();
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
    guardian.stop();
  });

  test('should track requests', () => {
    guardian.start();
    guardian.trackRequest();
    expect(guardian.getProtectionLayer().getActiveRequests()).toBe(1);
    guardian.trackRequest();
    expect(guardian.getProtectionLayer().getActiveRequests()).toBe(2);
    guardian.trackRequestComplete();
    expect(guardian.getProtectionLayer().getActiveRequests()).toBe(1);
    guardian.trackRequestComplete();
    expect(guardian.getProtectionLayer().getActiveRequests()).toBe(0);
    guardian.stop();
  });

  test('should emit started event', (done) => {
    guardian.once('started', () => {
      done();
    });
    guardian.start();
  });

  test('should emit stopped event', (done) => {
    guardian.start();
    guardian.once('stopped', () => {
      done();
    });
    guardian.stop();
  });

  test('should emit metric events', (done) => {
    guardian.start();
    guardian.once('metric', (metrics: RuntimeMetrics) => {
      expect(metrics).toBeDefined();
      expect(metrics).toHaveProperty('timestamp');
      done();
    });
    // Wait for metrics collection (happens every 1 second)
    setTimeout(() => {}, 1100);
  });

  test('should check protection status', () => {
    guardian.start();
    const isActive = guardian.isProtectionActive();
    expect(typeof isActive).toBe('boolean');
    guardian.stop();
  });

  test('should check if request should be rejected', () => {
    guardian.start();
    const shouldReject = guardian.shouldRejectRequest();
    expect(typeof shouldReject).toBe('boolean');
    guardian.stop();
  });

  test('should get rejection response', () => {
    const response = guardian.getRejectionResponse();
    expect(response).toHaveProperty('statusCode');
    expect(response).toHaveProperty('message');
    expect(typeof response.statusCode).toBe('number');
    expect(typeof response.message).toBe('string');
  });

  test('should initialize with config', () => {
    const configGuardian = new Guardian({
      eventLoop: { thresholdMs: 50 },
      memory: { rssLimit: 1000000 },
    });
    expect(() => configGuardian.start()).not.toThrow();
    configGuardian.stop();
  });

  test('should init and start', () => {
    const newGuardian = new Guardian();
    expect(() =>
      newGuardian.init({ eventLoop: { thresholdMs: 100 } })
    ).not.toThrow();
    newGuardian.stop();
  });
});
