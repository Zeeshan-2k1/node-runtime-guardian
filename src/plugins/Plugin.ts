import { RuntimeMetrics } from '../types';

/**
 * Base interface for Guardian plugins
 */
export interface GuardianPlugin {
  /**
   * Called when metrics are updated
   */
  onMetricUpdate(data: RuntimeMetrics): void;

  /**
   * Called when plugin is registered
   */
  onRegister?(): void;

  /**
   * Called when plugin is unregistered
   */
  onUnregister?(): void;

  /**
   * Plugin name
   */
  name: string;
}

/**
 * Plugin registry for managing plugins
 */
export class PluginRegistry {
  private plugins: Map<string, GuardianPlugin> = new Map();

  /**
   * Register a plugin
   */
  register(plugin: GuardianPlugin): void {
    if (this.plugins.has(plugin.name)) {
      throw new Error(
        `Plugin with name "${plugin.name}" is already registered`
      );
    }

    this.plugins.set(plugin.name, plugin);
    if (plugin.onRegister) {
      plugin.onRegister();
    }
  }

  /**
   * Unregister a plugin
   */
  unregister(name: string): void {
    const plugin = this.plugins.get(name);
    if (plugin) {
      if (plugin.onUnregister) {
        plugin.onUnregister();
      }
      this.plugins.delete(name);
    }
  }

  /**
   * Get a plugin by name
   */
  get(name: string): GuardianPlugin | undefined {
    return this.plugins.get(name);
  }

  /**
   * Get all registered plugins
   */
  getAll(): GuardianPlugin[] {
    return Array.from(this.plugins.values());
  }

  /**
   * Notify all plugins of metric update
   */
  notifyMetrics(data: RuntimeMetrics): void {
    this.plugins.forEach((plugin) => {
      try {
        plugin.onMetricUpdate(data);
      } catch (error) {
        // Silently handle plugin errors to prevent breaking the main flow
        console.error(`Error in plugin ${plugin.name}:`, error);
      }
    });
  }

  /**
   * Clear all plugins
   */
  clear(): void {
    this.plugins.forEach((plugin) => {
      if (plugin.onUnregister) {
        plugin.onUnregister();
      }
    });
    this.plugins.clear();
  }
}
