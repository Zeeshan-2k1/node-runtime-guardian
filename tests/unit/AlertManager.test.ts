import { AlertManager } from '../../src/alerting/AlertManager';
import { AlertDeliveryResult } from '../../src/alerting/AlertChannel';
import { Guardian } from '../../src/core/Guardian';
import { WarningEvent, RuntimeMetrics } from '../../src/types';
import * as httpClient from '../../src/alerting/httpsClient';

// Mock HTTP so no real network calls happen
jest.mock('../../src/alerting/httpsClient');
const mockSendHttpRequest = httpClient.sendHttpRequest as jest.MockedFunction<
  typeof httpClient.sendHttpRequest
>;

// Shared fixture: a minimal RuntimeMetrics object
const mockMetrics: RuntimeMetrics = {
  eventLoopDelay: { mean: 5, max: 10, min: 1, p50: 4, p95: 8, p99: 9 },
  memory: {
    heapUsed: 50_000_000,
    heapTotal: 100_000_000,
    rss: 120_000_000,
    external: 1_000_000,
    arrayBuffers: 500_000,
  },
  gc: {
    estimatedCycles: 10,
    minorGCCount: 8,
    majorGCCount: 2,
    gcPressure: 0.3,
  },
  threadPool: { saturationLevel: 0.2, estimatedQueueSize: 0, avgLatency: 0.3 },
  cpu: { user: 50, system: 20 },
  activeRequests: 5,
  timestamp: Date.now(),
};

describe('AlertManager', () => {
  let guardian: Guardian;

  beforeEach(() => {
    jest.clearAllMocks();
    // Resolve all HTTP calls as successful by default
    mockSendHttpRequest.mockResolvedValue({ statusCode: 200, body: 'ok' });

    guardian = new Guardian({
      eventLoop: { enabled: true },
      memory: { enabled: true },
    });
  });

  afterEach(() => {
    guardian.stop();
  });

  test('should start and stop without errors', () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      channels: [{ type: 'webhook', url: 'https://example.com/hook' }],
    });

    expect(() => manager.start()).not.toThrow();
    expect(manager.getIsRunning()).toBe(true);
    expect(() => manager.stop()).not.toThrow();
    expect(manager.getIsRunning()).toBe(false);
  });

  test('should not start if disabled', () => {
    const manager = new AlertManager(guardian, {
      enabled: false,
      channels: [{ type: 'webhook', url: 'https://example.com/hook' }],
    });

    manager.start();
    expect(manager.getIsRunning()).toBe(false);
  });

  test('should dispatch alert when Guardian emits a warning', (done) => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 0, // Disable cooldown for testing
      channels: [{ type: 'webhook', url: 'https://example.com/hook' }],
    });

    manager.start();

    // Listen for the 'alertSent' event from the manager
    manager.on('alertSent', (result: AlertDeliveryResult) => {
      expect(result.success).toBe(true);
      expect(result.channel).toContain('Webhook');
      manager.stop();
      done();
    });

    // Simulate a warning event from Guardian
    const warning: WarningEvent = {
      type: 'eventLoopBlocked',
      message: 'Event loop delay: 150ms',
      severity: 'medium',
      metrics: mockMetrics,
      timestamp: Date.now(),
    };
    guardian.emit('warning', warning);
  });

  test('should set severity to high for anomaly events', (done) => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 0,
      channels: [{ type: 'webhook', url: 'https://example.com/hook' }],
    });

    manager.start();

    manager.on('alertSent', () => {
      // Inspect the payload that was sent
      const sentBody = JSON.parse(mockSendHttpRequest.mock.calls[0][0].body!);
      expect(sentBody.severity).toBe('high');
      manager.stop();
      done();
    });

    guardian.emit('anomaly', {
      type: 'eventLoopSpike',
      message: 'Spike detected',
      metrics: mockMetrics,
    });
  });

  test('should set severity to critical for protectionActivated', (done) => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 0,
      channels: [{ type: 'webhook', url: 'https://example.com/hook' }],
    });

    manager.start();

    manager.on('alertSent', () => {
      const sentBody = JSON.parse(mockSendHttpRequest.mock.calls[0][0].body!);
      expect(sentBody.severity).toBe('critical');
      manager.stop();
      done();
    });

    guardian.emit('protectionActivated', {
      reason: 'Event loop delay too high',
      metrics: mockMetrics,
    });
  });

  test('should suppress duplicate alerts within cooldown window', async () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 60_000, // 60 second cooldown
      channels: [{ type: 'webhook', url: 'https://example.com/hook' }],
    });

    manager.start();

    const warning: WarningEvent = {
      type: 'eventLoopBlocked',
      message: 'Delay: 150ms',
      severity: 'medium',
      metrics: mockMetrics,
      timestamp: Date.now(),
    };

    // Fire the same warning type twice rapidly
    guardian.emit('warning', warning);

    // Small delay to let the first dispatch complete
    await new Promise((r) => setTimeout(r, 50));

    guardian.emit('warning', warning);
    await new Promise((r) => setTimeout(r, 50));

    // Only one HTTP call should have been made (second was suppressed)
    expect(mockSendHttpRequest).toHaveBeenCalledTimes(1);

    manager.stop();
  });

  test('should respect per-channel severity filter', async () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 0,
      channels: [
        {
          type: 'webhook',
          name: 'critical-only',
          url: 'https://example.com/critical',
          severityFilter: ['critical'],
        },
      ],
    });

    manager.start();

    // Emit a 'medium' severity warning — should NOT trigger the channel
    const warning: WarningEvent = {
      type: 'gcPressure',
      message: 'GC pressure rising',
      severity: 'medium',
      metrics: mockMetrics,
      timestamp: Date.now(),
    };

    guardian.emit('warning', warning);
    await new Promise((r) => setTimeout(r, 50));

    // No HTTP call because severity doesn't match
    expect(mockSendHttpRequest).not.toHaveBeenCalled();

    manager.stop();
  });

  test('should dispatch to multiple channels', (done) => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 0,
      channels: [
        { type: 'webhook', name: 'hook-1', url: 'https://a.com/hook' },
        { type: 'webhook', name: 'hook-2', url: 'https://b.com/hook' },
      ],
    });

    manager.start();

    let sentCount = 0;
    manager.on('alertSent', () => {
      sentCount++;
      if (sentCount === 2) {
        // Both channels received the alert
        expect(mockSendHttpRequest).toHaveBeenCalledTimes(2);
        manager.stop();
        done();
      }
    });

    guardian.emit('warning', {
      type: 'memoryLimit',
      message: 'Memory exceeded',
      severity: 'high',
      metrics: mockMetrics,
      timestamp: Date.now(),
    });
  });

  test('should isolate channel errors — one failure does not block others', (done) => {
    // First channel fails, second succeeds
    mockSendHttpRequest
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ statusCode: 200, body: 'ok' });

    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 0,
      channels: [
        { type: 'webhook', name: 'broken', url: 'https://broken.com/hook' },
        { type: 'webhook', name: 'working', url: 'https://working.com/hook' },
      ],
    });

    manager.start();

    const events: string[] = [];
    manager.on('alertFailed', () => events.push('failed'));
    manager.on('alertSent', () => events.push('sent'));

    guardian.emit('warning', {
      type: 'threadPoolSaturated',
      message: 'Thread pool saturated',
      severity: 'high',
      metrics: mockMetrics,
      timestamp: Date.now(),
    });

    setTimeout(() => {
      // One failed, one succeeded
      expect(events).toContain('failed');
      expect(events).toContain('sent');
      manager.stop();
      done();
    }, 100);
  });

  test('should track alert history', async () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      cooldownMs: 0,
      channels: [{ type: 'webhook', url: 'https://example.com/hook' }],
    });

    manager.start();

    guardian.emit('warning', {
      type: 'eventLoopBlocked',
      message: 'Alert 1',
      severity: 'medium',
      metrics: mockMetrics,
      timestamp: Date.now(),
    });

    await new Promise((r) => setTimeout(r, 50));

    const history = manager.getAlertHistory();
    expect(history.length).toBe(1);
    expect(history[0].type).toBe('eventLoopBlocked');

    manager.stop();
  });

  test('should add and remove channels dynamically', () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      channels: [],
    });

    expect(manager.getChannelCount()).toBe(0);

    manager.addChannel({
      type: 'webhook',
      name: 'dynamic-hook',
      url: 'https://dynamic.com/hook',
    });
    expect(manager.getChannelCount()).toBe(1);

    manager.removeChannel('dynamic-hook');
    expect(manager.getChannelCount()).toBe(0);
  });

  test('should throw when adding a duplicate channel name', () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      channels: [
        { type: 'webhook', name: 'my-hook', url: 'https://example.com' },
      ],
    });

    expect(() => {
      manager.addChannel({
        type: 'webhook',
        name: 'my-hook',
        url: 'https://other.com',
      });
    }).toThrow('already registered');
  });

  test('should send a test alert to a specific channel', async () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      channels: [
        { type: 'webhook', name: 'test-hook', url: 'https://example.com' },
      ],
    });

    const result = await manager.testChannel('test-hook');
    expect(result.success).toBe(true);

    // Verify the test payload was sent
    const sentBody = JSON.parse(mockSendHttpRequest.mock.calls[0][0].body!);
    expect(sentBody.type).toBe('test');
    expect(sentBody.title).toBe('Test Alert');
  });

  test('should return error for non-existent channel in testChannel', async () => {
    const manager = new AlertManager(guardian, {
      enabled: true,
      channels: [],
    });

    const result = await manager.testChannel('nonexistent');
    expect(result.success).toBe(false);
    expect(result.error).toContain('not found');
  });
});
