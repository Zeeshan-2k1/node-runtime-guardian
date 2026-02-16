import { GCMonitor } from '../../src/core/GCMonitor';

describe('GCMonitor', () => {
  let monitor: GCMonitor;

  beforeEach(() => {
    monitor = new GCMonitor({
      enabled: true,
      pressureThreshold: 0.7,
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
    expect(metrics).toHaveProperty('estimatedCycles');
    expect(metrics).toHaveProperty('minorGCCount');
    expect(metrics).toHaveProperty('majorGCCount');
    expect(metrics).toHaveProperty('gcPressure');
    expect(metrics.estimatedCycles).toBeGreaterThanOrEqual(0);
    expect(metrics.minorGCCount).toBeGreaterThanOrEqual(0);
    expect(metrics.majorGCCount).toBeGreaterThanOrEqual(0);
    expect(metrics.gcPressure).toBeGreaterThanOrEqual(0);
    expect(metrics.gcPressure).toBeLessThanOrEqual(1);
    monitor.stop();
  });

  test('should not start if disabled', () => {
    const disabledMonitor = new GCMonitor({ enabled: false });
    expect(() => disabledMonitor.start()).not.toThrow();
    disabledMonitor.stop();
  });

  test('should emit metric events', (done) => {
    monitor.start();
    monitor.once('metric', (metrics) => {
      expect(metrics).toHaveProperty('estimatedCycles');
      expect(metrics).toHaveProperty('gcPressure');
      done();
    });
    // Wait for collection (happens every 100ms)
    setTimeout(() => {}, 150);
  });
});
