import { EventLoopMonitor } from '../../src/core/EventLoopMonitor';

describe('EventLoopMonitor', () => {
  let monitor: EventLoopMonitor;

  beforeEach(() => {
    monitor = new EventLoopMonitor({
      enabled: true,
      thresholdMs: 100,
      intervalMs: 100,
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
    expect(metrics).toHaveProperty('mean');
    expect(metrics).toHaveProperty('max');
    expect(metrics).toHaveProperty('min');
    expect(metrics).toHaveProperty('p50');
    expect(metrics).toHaveProperty('p95');
    expect(metrics).toHaveProperty('p99');
    monitor.stop();
  });

  test('should reset metrics', () => {
    monitor.start();
    expect(() => monitor.reset()).not.toThrow();
    monitor.stop();
  });

  test('should not start if disabled', () => {
    const disabledMonitor = new EventLoopMonitor({ enabled: false });
    disabledMonitor.start();
    // Should not throw, but monitoring should not be active
    disabledMonitor.stop();
  });
});
