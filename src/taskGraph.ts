/**
 * Task Graph - DAG-based task orchestration
 *
 * Tasks form a Directed Acyclic Graph (DAG) where:
 * - Nodes are tasks with inputs/outputs
 * - Edges represent dependencies
 * - Execution follows topological order with parallelization
 */

import {
  type TaskId,
  type TaskNode,
  type TaskType,
  type TaskStatus,
  type ExecutionPlan,
  type AgentId,
  globalEventBus,
} from './types.js'

// ============================================================================
// Task Graph Implementation
// ============================================================================

export class TaskGraph {
  private nodes: Map<TaskId, TaskNode> = new Map()
  private edges: Map<TaskId, Set<TaskId>> = new Map()  // task -> tasks that depend on it

  // Add a task node
  addTask(config: {
    id?: TaskId
    type: TaskType
    priority?: number
    input?: unknown
    dependsOn?: TaskId[]
  }): TaskNode {
    const id = config.id || generateTaskId()
    const task: TaskNode = {
      id,
      type: config.type,
      status: 'pending',
      priority: config.priority || 5,
      input: config.input,
      output: undefined,
      dependsOn: config.dependsOn || [],
      assignedTo: null,
      createdAt: Date.now(),
    }

    this.nodes.set(id, task)

    // Update edges
    for (const depId of task.dependsOn) {
      if (!this.edges.has(depId)) {
        this.edges.set(depId, new Set())
      }
      this.edges.get(depId)!.add(id)
    }

    globalEventBus.publish({
      type: 'TASK_CREATED',
      timestamp: Date.now(),
      source: 'system',
      payload: { taskId: id, type: config.type },
    })

    return task
  }

  // Get task by ID
  getTask(taskId: TaskId): TaskNode | undefined {
    return this.nodes.get(taskId)
  }

  // Update task status
  updateTaskStatus(taskId: TaskId, status: TaskStatus, output?: unknown, error?: string): void {
    const task = this.nodes.get(taskId)
    if (!task) return

    task.status = status

    if (status === 'running') {
      task.startedAt = Date.now()
    } else if (status === 'completed' || status === 'failed') {
      task.completedAt = Date.now()
      if (output !== undefined) task.output = output
      if (error) task.error = error
    }

    const eventType = status === 'completed' ? 'TASK_COMPLETED'
      : status === 'failed' ? 'TASK_FAILED'
      : status === 'running' ? 'TASK_STARTED'
      : 'TASK_STATUS_CHANGED'

    globalEventBus.publish({
      type: eventType,
      timestamp: Date.now(),
      source: 'system',
      payload: { taskId, status, output, error },
    })
  }

  // Assign task to agent
  assignTask(taskId: TaskId, agentId: AgentId): boolean {
    const task = this.nodes.get(taskId)
    if (!task || task.assignedTo) return false
    task.assignedTo = agentId
    return true
  }

  // Get tasks ready for execution (all dependencies completed)
  getReadyTasks(): TaskNode[] {
    const ready: TaskNode[] = []

    for (const task of this.nodes.values()) {
      if (task.status !== 'pending' || task.assignedTo) continue

      // Check if all dependencies are completed
      const depsCompleted = task.dependsOn.every(depId => {
        const dep = this.nodes.get(depId)
        return dep?.status === 'completed'
      })

      if (depsCompleted) {
        ready.push(task)
      }
    }

    // Sort by priority
    return ready.sort((a, b) => b.priority - a.priority)
  }

  // Get executable tasks grouped by parallelization potential
  getExecutableTasks(): TaskNode[][] {
    const groups: TaskNode[][] = []
    const assigned = new Set<AgentId>()

    while (true) {
      const ready = this.getReadyTasks()
      if (ready.length === 0) break

      const batch: TaskNode[] = []
      const batchAgents = new Set<AgentId>()

      for (const task of ready) {
        // Check if task has a preferred agent already assigned
        if (task.assignedTo && batchAgents.has(task.assignedTo)) {
          continue
        }
        batch.push(task)
        if (task.assignedTo) {
          batchAgents.add(task.assignedTo)
        }
      }

      if (batch.length === 0) break
      groups.push(batch)

      // Mark batch as "in progress" conceptually
      for (const task of batch) {
        if (!task.assignedTo) {
          task.assignedTo = 'pending'
        }
      }
    }

    return groups
  }

  // Generate execution plan
  createExecutionPlan(): ExecutionPlan {
    const plan: ExecutionPlan = {
      id: `plan_${Date.now()}`,
      tasks: [],
      estimatedDuration: 0,
      parallelizable: [],
    }

    const visited = new Set<TaskId>()
    const levels: TaskNode[][] = []

    // Topological sort with level grouping
    while (visited.size < this.nodes.size) {
      const level: TaskNode[] = []

      for (const task of this.nodes.values()) {
        if (visited.has(task.id)) continue

        // Check if all dependencies are in previous levels
        const depsInPreviousLevels = task.dependsOn.every(depId => visited.has(depId))

        if (depsInPreviousLevels) {
          level.push(task)
        }
      }

      if (level.length === 0 && visited.size < this.nodes.size) {
        // Circular dependency detected
        break
      }

      levels.push(level)
      level.forEach(t => visited.add(t.id))
    }

    // Convert to plan format
    plan.tasks = Array.from(visited)
    plan.parallelizable = levels

    return plan
  }

  // Check if graph has cycles (for DAG validation)
  hasCycle(): boolean {
    const visited = new Set<TaskId>()
    const recStack = new Set<TaskId>()

    const dfs = (nodeId: TaskId): boolean => {
      visited.add(nodeId)
      recStack.add(nodeId)

      const task = this.nodes.get(nodeId)
      if (task) {
        for (const depId of task.dependsOn) {
          if (!visited.has(depId) && dfs(depId)) return true
          if (recStack.has(depId)) return true
        }
      }

      recStack.delete(nodeId)
      return false
    }

    for (const nodeId of this.nodes.keys()) {
      if (!visited.has(nodeId)) {
        if (dfs(nodeId)) return true
      }
    }

    return false
  }

  // Get graph statistics
  getStats() {
    const tasks = Array.from(this.nodes.values())
    return {
      totalTasks: tasks.length,
      byStatus: tasks.reduce((acc, t) => {
        acc[t.status] = (acc[t.status] || 0) + 1
        return acc
      }, {} as Record<string, number>),
      byType: tasks.reduce((acc, t) => {
        acc[t.type] = (acc[t.type] || 0) + 1
        return acc
      }, {} as Record<string, number>),
      completedTasks: tasks.filter(t => t.status === 'completed').length,
      failedTasks: tasks.filter(t => t.status === 'failed').length,
      pendingTasks: tasks.filter(t => t.status === 'pending').length,
    }
  }

  // Get all tasks
  getAllTasks(): TaskNode[] {
    return Array.from(this.nodes.values())
  }
}

// ============================================================================
// Task Executor
// ============================================================================

export type TaskExecutor = (task: TaskNode, context: TaskContext) => Promise<unknown>

export interface TaskContext {
  mesh: import('./agent.js').MessageMesh
  getAgent: (id: AgentId) => import('./agent.js').Agent | undefined
  cancelToken?: AbortController
}

export class TaskExecutorManager {
  private executors: Map<TaskType, TaskExecutor> = new Map()

  registerExecutor(type: TaskType, executor: TaskExecutor): void {
    this.executors.set(type, executor)
  }

  async execute(task: TaskNode, context: TaskContext): Promise<unknown> {
    const executor = this.executors.get(task.type)
    if (!executor) {
      throw new Error(`No executor registered for task type: ${task.type}`)
    }

    return await executor(task, context)
  }

  hasExecutor(type: TaskType): boolean {
    return this.executors.has(type)
  }
}

// ============================================================================
// ID Generator
// ============================================================================

function generateTaskId(): TaskId {
  return `task_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`
}
