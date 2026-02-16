import { ThreadPoolMonitor } from '../../src/core/ThreadPoolMonitor';

describe('ThreadPoolMonitor', () => {
  let monitor: ThreadPoolMonitor;

  beforeEach(() => {
    monitor = new ThreadPoolMonitor({
      enabled: true,
      saturationThreshold: 0.8,
    });
  });

  afterEach(() => {
    monitor.stop();
  });

  test('should start and stop monitoring', () => {
    expect(() => monitor.start()).not.toThrow();
    expect(() => monitor.stop()).not.toThrow();
  });

  test('should get metrics', () => {
    monitor.start();
    const metrics = monitor.getMetrics();
    expect(metrics).toHaveProperty('saturationLevel');
    expect(metrics).toHaveProperty('estimatedQueueSize');
    expect(metrics).toHaveProperty('avgLatency');
    expect(metrics.saturationLevel).toBeGreaterThanOrEqual(0);
    expect(metrics.saturationLevel).toBeLessThanOrEqual(1);
    expect(metrics.estimatedQueueSize).toBeGreaterThanOrEqual(0);
    expect(metrics.avgLatency).toBeGreaterThanOrEqual(0);
    monitor.stop();
  });

  test('should return empty metrics when not started', () => {
    const metrics = monitor.getMetrics();
    expect(metrics.saturationLevel).toBe(0);
    expect(metrics.estimatedQueueSize).toBe(0);
    expect(metrics.avgLatency).toBe(0);
  });

  test('should not start if disabled', () => {
    const disabledMonitor = new ThreadPoolMonitor({ enabled: false });
    expect(() => disabledMonitor.start()).not.toThrow();
    disabledMonitor.stop();
  });

  test('should emit metric events', (done) => {
    monitor.start();
    monitor.once('metric', (metrics) => {
      expect(metrics).toHaveProperty('saturationLevel');
      expect(metrics).toHaveProperty('estimatedQueueSize');
      expect(metrics).toHaveProperty('avgLatency');
      done();
    });
    // Wait for measurement (happens every 100ms)
    setTimeout(() => {}, 150);
  });
});
