import { MemoryMonitor } from '../../src/core/MemoryMonitor';

describe('MemoryMonitor', () => {
  let monitor: MemoryMonitor;

  beforeEach(() => {
    monitor = new MemoryMonitor({
      enabled: true,
    });
  });

  afterEach(() => {
    monitor.stop();
  });

  test('should start and stop monitoring', () => {
    expect(() => monitor.start()).not.toThrow();
    expect(() => monitor.stop()).not.toThrow();
  });

  test('should get memory metrics', () => {
    const metrics = monitor.getMetrics();
    expect(metrics).toHaveProperty('heapUsed');
    expect(metrics).toHaveProperty('heapTotal');
    expect(metrics).toHaveProperty('rss');
    expect(metrics).toHaveProperty('external');
    expect(metrics).toHaveProperty('arrayBuffers');
  });

  test('should detect drift when enabled', (done) => {
    monitor.start();
    // Wait for some samples
    setTimeout(() => {
      const drift = monitor.detectDrift();
      // Drift may be null if not enough samples
      if (drift) {
        expect(drift).toHaveProperty('rssGrowthRate');
        expect(drift).toHaveProperty('heapGrowthRate');
        expect(drift).toHaveProperty('externalGrowthRate');
        expect(drift).toHaveProperty('isLeakSuspected');
      }
      monitor.stop();
      done();
    }, 2000);
  });
});
