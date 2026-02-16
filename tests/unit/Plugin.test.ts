import { PluginRegistry, GuardianPlugin } from '../../src/plugins/Plugin';
import { RuntimeMetrics } from '../../src/types';

describe('PluginRegistry', () => {
  let registry: PluginRegistry;

  beforeEach(() => {
    registry = new PluginRegistry();
  });

  afterEach(() => {
    registry.clear();
  });

  test('should register a plugin', () => {
    const plugin: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
    };

    expect(() => registry.register(plugin)).not.toThrow();
  });

  test('should not register duplicate plugin names', () => {
    const plugin1: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
    };

    const plugin2: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
    };

    registry.register(plugin1);
    expect(() => registry.register(plugin2)).toThrow(
      'Plugin with name "test-plugin" is already registered'
    );
  });

  test('should unregister a plugin', () => {
    const plugin: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
      onUnregister: jest.fn(),
    };

    registry.register(plugin);
    expect(() => registry.unregister('test-plugin')).not.toThrow();
    expect(plugin.onUnregister).toHaveBeenCalled();
  });

  test('should get a plugin by name', () => {
    const plugin: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
    };

    registry.register(plugin);
    const retrieved = registry.get('test-plugin');
    expect(retrieved).toBe(plugin);
  });

  test('should return undefined for non-existent plugin', () => {
    const retrieved = registry.get('non-existent');
    expect(retrieved).toBeUndefined();
  });

  test('should get all registered plugins', () => {
    const plugin1: GuardianPlugin = {
      name: 'plugin-1',
      onMetricUpdate: jest.fn(),
    };

    const plugin2: GuardianPlugin = {
      name: 'plugin-2',
      onMetricUpdate: jest.fn(),
    };

    registry.register(plugin1);
    registry.register(plugin2);

    const all = registry.getAll();
    expect(all).toHaveLength(2);
    expect(all).toContain(plugin1);
    expect(all).toContain(plugin2);
  });

  test('should notify all plugins of metric updates', () => {
    const plugin1: GuardianPlugin = {
      name: 'plugin-1',
      onMetricUpdate: jest.fn(),
    };

    const plugin2: GuardianPlugin = {
      name: 'plugin-2',
      onMetricUpdate: jest.fn(),
    };

    registry.register(plugin1);
    registry.register(plugin2);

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

    registry.notifyMetrics(metrics);

    expect(plugin1.onMetricUpdate).toHaveBeenCalledWith(metrics);
    expect(plugin2.onMetricUpdate).toHaveBeenCalledWith(metrics);
  });

  test('should call onRegister when plugin is registered', () => {
    const plugin: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
      onRegister: jest.fn(),
    };

    registry.register(plugin);
    expect(plugin.onRegister).toHaveBeenCalled();
  });

  test('should call onUnregister when plugin is unregistered', () => {
    const plugin: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
      onUnregister: jest.fn(),
    };

    registry.register(plugin);
    registry.unregister('test-plugin');
    expect(plugin.onUnregister).toHaveBeenCalled();
  });

  test('should handle plugin errors gracefully', () => {
    // Mock console.error to suppress error output during test
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const plugin: GuardianPlugin = {
      name: 'error-plugin',
      onMetricUpdate: () => {
        throw new Error('Plugin error');
      },
    };

    registry.register(plugin);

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

    // Should not throw, errors are caught internally
    expect(() => registry.notifyMetrics(metrics)).not.toThrow();

    // Verify that console.error was called with the error
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('Error in plugin error-plugin'),
      expect.any(Error)
    );

    // Restore console.error
    errorSpy.mockRestore();
  });

  test('should clear all plugins', () => {
    const plugin: GuardianPlugin = {
      name: 'test-plugin',
      onMetricUpdate: jest.fn(),
      onUnregister: jest.fn(),
    };

    registry.register(plugin);
    registry.clear();

    expect(plugin.onUnregister).toHaveBeenCalled();
    expect(registry.getAll()).toHaveLength(0);
  });
});
