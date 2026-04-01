/**
 * Agent - Core agent implementation
 */

import {
  type AgentId,
  type AgentRole,
  type AgentStatus,
  type AgentMessage,
  type AgentCapabilities,
  type MeshEvent,
  globalEventBus,
} from './types.js'

// ============================================================================
// Agent Implementation
// ============================================================================

export class Agent {
  readonly id: AgentId
  readonly name: string
  readonly role: AgentRole
  private _status: AgentStatus = 'idle'
  readonly capabilities: AgentCapabilities
  readonly createdAt: number
  private lastSeen: number

  // Message handlers
  private messageHandlers: Map<string, (message: AgentMessage) => Promise<unknown>> = new Map()

  constructor(config: {
    id?: AgentId
    name: string
    role: AgentRole
    capabilities?: Partial<AgentCapabilities>
  }) {
    this.id = config.id || generateId('agent')
    this.name = config.name
    this.role = config.role
    this.createdAt = Date.now()
    this.lastSeen = Date.now()
    this.capabilities = {
      tools: config.capabilities?.tools || [],
      languages: config.capabilities?.languages || ['english'],
      maxConcurrency: config.capabilities?.maxConcurrency || 3,
    }
  }

  get status(): AgentStatus {
    return this._status
  }

  get lastSeenAt(): number {
    return this.lastSeen
  }

  setStatus(status: AgentStatus): void {
    this._status = status
    this.lastSeen = Date.now()
    this.publishEvent('AGENT_STATUS_CHANGED', { status })
  }

  // Register a message handler
  onMessage(method: string, handler: (message: AgentMessage) => Promise<unknown>): void {
    this.messageHandlers.set(method, handler)
  }

  // Handle incoming message
  async handleMessage(message: AgentMessage): Promise<unknown | null> {
    if (message.to !== this.id && message.to !== 'broadcast') {
      return null
    }

    this.lastSeen = Date.now()

    // Find handler
    const payload = message.payload as { method?: string }
    const method = payload?.method || 'default'

    const handler = this.messageHandlers.get(method)
    if (handler) {
      return await handler(message)
    }

    return null
  }

  // Send a message through the mesh
  send(mesh: MessageMesh, to: AgentId | 'broadcast', type: AgentMessage['type'], payload: unknown): AgentMessage {
    const message: AgentMessage = {
      id: generateId('msg'),
      from: this.id,
      to,
      type,
      payload,
      timestamp: Date.now(),
    }

    mesh.deliver(message)
    this.publishEvent('MESSAGE_SENT', { messageId: message.id, to })

    return message
  }

  // Publish event to global bus
  private publishEvent(type: MeshEvent['type'], payload: Record<string, unknown>): void {
    globalEventBus.publish({
      type,
      timestamp: Date.now(),
      source: this.id,
      payload,
    })
  }

  // Get agent info
  toJSON() {
    return {
      id: this.id,
      name: this.name,
      role: this.role,
      status: this._status,
      capabilities: this.capabilities,
      createdAt: this.createdAt,
      lastSeen: this.lastSeen,
    }
  }
}

// ============================================================================
// Message Mesh - Agent Communication Network
// ============================================================================

export class MessageMesh {
  private agents: Map<AgentId, Agent> = new Map()
  private messageLog: AgentMessage[] = []
  private readonly maxLogSize = 10000

  // Register an agent with the mesh
  register(agent: Agent): void {
    this.agents.set(agent.id, agent)
    globalEventBus.publish({
      type: 'AGENT_REGISTERED',
      timestamp: Date.now(),
      source: 'system',
      payload: { agentId: agent.id, name: agent.name },
    })
  }

  // Unregister an agent
  unregister(agentId: AgentId): void {
    this.agents.delete(agentId)
    globalEventBus.publish({
      type: 'AGENT_UNREGISTERED',
      timestamp: Date.now(),
      source: 'system',
      payload: { agentId },
    })
  }

  // Deliver a message to target agent(s)
  deliver(message: AgentMessage): void {
    // Log the message
    this.messageLog.push(message)
    if (this.messageLog.length > this.maxLogSize) {
      this.messageLog.shift()
    }

    // Deliver to recipient
    if (message.to === 'broadcast') {
      // Broadcast to all agents except sender
      for (const agent of this.agents.values()) {
        if (agent.id !== message.from) {
          agent.handleMessage(message)
        }
      }
    } else {
      // Direct message
      const recipient = this.agents.get(message.to)
      if (recipient) {
        recipient.handleMessage(message)
      }
    }

    globalEventBus.publish({
      type: 'MESSAGE_SENT',
      timestamp: Date.now(),
      source: message.from,
      payload: { messageId: message.id, to: message.to },
    })
  }

  // Get agent by ID
  getAgent(agentId: AgentId): Agent | undefined {
    return this.agents.get(agentId)
  }

  // Get all agents
  getAllAgents(): Agent[] {
    return Array.from(this.agents.values())
  }

  // Get agents by role
  getAgentsByRole(role: AgentRole): Agent[] {
    return this.getAllAgents().filter(a => a.role === role)
  }

  // Get message history
  getMessageHistory(limit = 100): AgentMessage[] {
    return this.messageLog.slice(-limit)
  }

  // Get mesh statistics
  getStats() {
    const agents = this.getAllAgents()
    return {
      totalAgents: agents.length,
      byRole: agents.reduce((acc, a) => {
        acc[a.role] = (acc[a.role] || 0) + 1
        return acc
      }, {} as Record<string, number>),
      byStatus: agents.reduce((acc, a) => {
        acc[a.status] = (acc[a.status] || 0) + 1
        return acc
      }, {} as Record<string, number>),
      totalMessages: this.messageLog.length,
    }
  }
}

// ============================================================================
// ID Generator
// ============================================================================

function generateId(prefix: string): string {
  const timestamp = Date.now().toString(36)
  const random = Math.random().toString(36).substring(2, 8)
  return `${prefix}_${timestamp}${random}`
}

// Re-export
export type { AgentRole, AgentStatus, AgentMessage } from './types.js'
