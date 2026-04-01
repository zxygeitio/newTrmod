/**
 * Agent Mesh - Multi-Agent Orchestration Framework
 *
 * A lightweight AI agent framework based on Claude Code's architecture
 * but designed for multi-agent collaboration and task orchestration.
 *
 * Core Design:
 * - Agents are independent processes that communicate via a message mesh
 * - Tasks form a DAG (Directed Acyclic Graph) for orchestration
 * - Sessions are federated across agent instances
 * - Memory provides persistent context
 * - Plugin bus enables extensible behaviors
 */

// ============================================================================
// Core Types
// ============================================================================

export type AgentId = string
export type SessionId = string
export type TaskId = string
export type MessageId = string

// Artifact for session context
export interface Artifact {
  id: string
  name: string
  type: string
  content: string
  createdAt: number
}

export type AgentStatus = 'idle' | 'busy' | 'offline'
export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
export type MessageType = 'request' | 'response' | 'event' | 'signal'

// ============================================================================
// Agent Types
// ============================================================================

export interface Agent {
  id: AgentId
  name: string
  role: AgentRole
  status: AgentStatus
  capabilities: string[]
  createdAt: number
  lastSeen: number
}

export type AgentRole =
  | 'coordinator'    // Orchestrates tasks across agents
  | 'executor'      // Executes specific tasks
  | 'reviewer'      // Reviews and validates outputs
  | 'planner'       // Creates execution plans
  | 'researcher'    // Gathers information

export interface AgentMessage {
  id: MessageId
  from: AgentId
  to: AgentId | 'broadcast'
  type: MessageType
  payload: unknown
  timestamp: number
  replyTo?: MessageId
}

export interface AgentCapabilities {
  tools: string[]
  languages: string[]
  maxConcurrency: number
}

// ============================================================================
// Task Graph (DAG-based orchestration)
// ============================================================================

export interface TaskNode {
  id: TaskId
  type: TaskType
  status: TaskStatus
  priority: number
  input: unknown
  output: unknown
  dependsOn: TaskId[]
  assignedTo: AgentId | null
  createdAt: number
  startedAt?: number
  completedAt?: number
  error?: string
}

export type TaskType =
  | 'code_review'
  | 'code_generate'
  | 'test_write'
  | 'debug'
  | 'refactor'
  | 'document'
  | 'research'
  | 'coordinate'

export interface TaskGraph {
  nodes: Map<TaskId, TaskNode>
  edges: Map<TaskId, TaskId[]>  // adjacency list
}

export interface ExecutionPlan {
  id: string
  tasks: TaskId[]
  estimatedDuration: number
  parallelizable: TaskNode[][]
}

// ============================================================================
// Session Federation
// ============================================================================

export interface FederatedSession {
  id: SessionId
  agents: AgentId[]
  tasks: TaskId[]
  createdAt: number
  status: 'active' | 'completed' | 'failed'
  context: SessionContext
}

export interface SessionContext {
  workingDirectory: string
  environment: Record<string, string>
  memory: MemorySnapshot
  artifacts: Artifact[]
}

// ============================================================================
// Memory Stream
// ============================================================================

export interface MemoryEntry {
  id: string
  type: MemoryType
  content: string
  embedding?: number[]
  importance: number
  createdAt: number
  expiresAt?: number
  tags: string[]
}

export type MemoryType = 'fact' | 'decision' | 'preference' | 'learning' | 'error'

export interface MemorySnapshot {
  entries: MemoryEntry[]
  summary: string
  lastUpdated: number
}

// ============================================================================
// Plugin System
// ============================================================================

export interface Plugin {
  id: string
  name: string
  version: string
  enabled: boolean
  hooks: PluginHooks
  execute(request: PluginRequest): Promise<PluginResponse>
}

export interface PluginHooks {
  onAgentRegister?: (agent: Agent) => void
  onTaskCreate?: (task: TaskNode) => void
  onTaskComplete?: (task: TaskNode) => void
  onMessageSend?: (message: AgentMessage) => void
  onSessionCreate?: (session: FederatedSession) => void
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
// Events
// ============================================================================

export type MeshEventType =
  | 'AGENT_REGISTERED'
  | 'AGENT_UNREGISTERED'
  | 'AGENT_STATUS_CHANGED'
  | 'TASK_CREATED'
  | 'TASK_STARTED'
  | 'TASK_COMPLETED'
  | 'TASK_FAILED'
  | 'TASK_STATUS_CHANGED'
  | 'MESSAGE_SENT'
  | 'SESSION_CREATED'
  | 'SESSION_ENDED'
  | 'PLUGIN_ENABLED'
  | 'PLUGIN_DISABLED'
  | 'MEMORY_ENTRY_ADDED'

export interface MeshEvent {
  type: MeshEventType
  timestamp: number
  source: AgentId
  payload: Record<string, unknown>
}

export class EventBus {
  private listeners: Map<MeshEventType, ((event: MeshEvent) => void)[]> = new Map()

  subscribe(eventType: MeshEventType, handler: (event: MeshEvent) => void): () => void {
    const handlers = this.listeners.get(eventType) || []
    handlers.push(handler)
    this.listeners.set(eventType, handlers)
    return () => {
      const current = this.listeners.get(eventType) || []
      this.listeners.set(eventType, current.filter(h => h !== handler))
    }
  }

  publish(event: MeshEvent): void {
    const handlers = this.listeners.get(event.type) || []
    handlers.forEach(h => h(event))
  }

  clear(): void {
    this.listeners.clear()
  }
}

export const globalEventBus = new EventBus()
