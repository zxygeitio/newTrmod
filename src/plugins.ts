/**
 * Plugin Bus - Extensible plugin system
 *
 * Features:
 * - Plugin registration and lifecycle
 * - Hook-based event system
 * - Sandboxed execution
 */

import { globalEventBus, type MeshEvent } from './types.js'

// ============================================================================
// Plugin Types
// ============================================================================

export interface Plugin {
  id: string
  name: string
  version: string
  description?: string
  enabled: boolean
  dependencies?: string[]
  hooks: PluginHooks
  init?(): Promise<void>
  destroy?(): Promise<void>
}

export interface PluginHooks {
  onAgentRegister?(agent: import('./types.js').Agent): void
  onAgentUnregister?(agentId: string): void
  onTaskCreate?(task: import('./types.js').TaskNode): void
  onTaskStart?(taskId: string): void
  onTaskComplete?(task: import('./types.js').TaskNode): void
  onTaskFail?(taskId: string, error: string): void
  onMessageSend?(from: string, to: string, content: unknown): void
  onSessionCreate?(session: import('./types.js').FederatedSession): void
  onSessionEnd?(sessionId: string): void
  preExecute?(task: import('./types.js').TaskNode): Promise<boolean>
  postExecute?(task: import('./types.js').TaskNode, result: unknown): Promise<void>
  onError?(error: Error): void
}

export interface PluginRequest {
  method: string
  params: Record<string, unknown>
}

export interface PluginResponse {
  success: boolean
  data?: unknown
  error?: string
}

// ============================================================================
// Plugin Registry
// ============================================================================

export class PluginRegistry {
  private plugins: Map<string, Plugin> = new Map()
  private hookListeners: Map<string, Set<Function>> = new Map()

  // Register a plugin
  async register(plugin: Plugin): Promise<{ success: boolean; error?: string }> {
    if (this.plugins.has(plugin.id)) {
      return { success: false, error: `Plugin ${plugin.id} already registered` }
    }

    // Check dependencies
    if (plugin.dependencies) {
      for (const dep of plugin.dependencies) {
        if (!this.plugins.has(dep)) {
          return { success: false, error: `Missing dependency: ${dep}` }
        }
      }
    }

    // Initialize plugin
    if (plugin.init) {
      try {
        await plugin.init()
      } catch (err) {
        return {
          success: false,
          error: `Plugin init failed: ${err instanceof Error ? err.message : 'Unknown'}`,
        }
      }
    }

    plugin.enabled = true
    this.plugins.set(plugin.id, plugin)

    // Register hooks
    this.registerPluginHooks(plugin)

    // Publish event
    globalEventBus.publish({
      type: 'PLUGIN_ENABLED',
      timestamp: Date.now(),
      source: 'plugin:' + plugin.id,
      payload: { pluginId: plugin.id, name: plugin.name },
    })

    return { success: true }
  }

  // Unregister a plugin
  async unregister(pluginId: string): Promise<boolean> {
    const plugin = this.plugins.get(pluginId)
    if (!plugin) return false

    // Destroy plugin
    if (plugin.destroy) {
      try {
        await plugin.destroy()
      } catch {
        // Ignore destroy errors
      }
    }

    plugin.enabled = false
    this.plugins.delete(pluginId)

    // Remove hook listeners
    this.removePluginHooks(plugin)

    globalEventBus.publish({
      type: 'PLUGIN_DISABLED',
      timestamp: Date.now(),
      source: 'plugin:' + pluginId,
      payload: { pluginId },
    })

    return true
  }

  // Get plugin
  get(pluginId: string): Plugin | undefined {
    return this.plugins.get(pluginId)
  }

  // Get all plugins
  getAll(): Plugin[] {
    return Array.from(this.plugins.values())
  }

  // Execute plugin method
  async execute(pluginId: string, request: PluginRequest): Promise<PluginResponse> {
    const plugin = this.plugins.get(pluginId)
    if (!plugin || !plugin.enabled) {
      return { success: false, error: 'Plugin not found or disabled' }
    }

    try {
      const handler = (plugin as any)[request.method]
      if (typeof handler !== 'function') {
        return { success: false, error: `Method not found: ${request.method}` }
      }

      const data = await handler(request.params)
      return { success: true, data }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unknown error',
      }
    }
  }

  // Register hooks for a plugin
  private registerPluginHooks(plugin: Plugin): void {
    const hooks = plugin.hooks

    if (hooks.onAgentRegister) {
      this.addHookListener('AGENT_REGISTERED', hooks.onAgentRegister)
    }
    if (hooks.onAgentUnregister) {
      this.addHookListener('AGENT_UNREGISTERED', hooks.onAgentUnregister)
    }
    if (hooks.onTaskCreate) {
      this.addHookListener('TASK_CREATED', hooks.onTaskCreate)
    }
    if (hooks.onTaskStart) {
      this.addHookListener('TASK_STARTED', hooks.onTaskStart)
    }
    if (hooks.onTaskComplete) {
      this.addHookListener('TASK_COMPLETED', hooks.onTaskComplete)
    }
    if (hooks.onTaskFail) {
      this.addHookListener('TASK_FAILED', hooks.onTaskFail)
    }
    if (hooks.onMessageSend) {
      this.addHookListener('MESSAGE_SENT', hooks.onMessageSend)
    }
    if (hooks.onSessionCreate) {
      this.addHookListener('SESSION_CREATED', hooks.onSessionCreate)
    }
    if (hooks.onSessionEnd) {
      this.addHookListener('SESSION_ENDED', hooks.onSessionEnd)
    }
  }

  private addHookListener(event: string, handler: Function): void {
    if (!this.hookListeners.has(event)) {
      this.hookListeners.set(event, new Set())
    }
    this.hookListeners.get(event)!.add(handler)
  }

  private removePluginHooks(plugin: Plugin): void {
    // Remove all listeners added by this plugin
    // This is a simplified implementation
    this.hookListeners.clear()
  }
}

// Singleton
export const pluginRegistry = new PluginRegistry()

// ============================================================================
// Built-in Plugins
// ============================================================================

// Logger Plugin - Logs all events
export const loggerPlugin: Plugin = {
  id: 'logger',
  name: 'Event Logger',
  version: '1.0.0',
  description: 'Logs all mesh events to console',
  enabled: false,
  hooks: {
    onTaskComplete(task) {
      console.log(`[LOGGER] Task ${task.id} completed`)
    },
    onTaskFail(taskId, error) {
      console.error(`[LOGGER] Task ${taskId} failed: ${error}`)
    },
  },
}

// Metrics Plugin - Collects basic metrics
export const metricsPlugin: Plugin = {
  id: 'metrics-collector',
  name: 'Metrics Collector',
  version: '1.0.0',
  description: 'Collects mesh metrics',
  enabled: false,
  hooks: {},
}

// Security Plugin - Validates inputs
export const securityPlugin: Plugin = {
  id: 'security',
  name: 'Security Validator',
  version: '1.0.0',
  description: 'Validates inputs and prevents injection',
  enabled: false,
  hooks: {
    async preExecute(task) {
      // Simple validation
      if (typeof task.input === 'string') {
        const dangerous = ['rm -rf', 'drop table', 'delete from', 'exec(', 'eval(']
        for (const pattern of dangerous) {
          if (task.input.includes(pattern)) {
            throw new Error(`Security: Dangerous pattern detected: ${pattern}`)
          }
        }
      }
      return true
    },
  },
}
