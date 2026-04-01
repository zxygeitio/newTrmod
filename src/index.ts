/**
 * Agent Mesh - Multi-Agent Orchestration Framework
 *
 * CLI Entry Point
 */

import { Agent, MessageMesh, type AgentMessage } from './agent.js'
import { CriticAgent, type CritiqueLevel } from './agents/critic.js'
import { TaskGraph, TaskExecutorManager, type TaskContext } from './taskGraph.js'
import { TaskExecutionEngine } from './executor.js'
import { memory, remember, recordDecision, learn, rememberError } from './memory.js'
import { metrics } from './metrics.js'
import { pluginRegistry, loggerPlugin, securityPlugin } from './plugins.js'
import { globalEventBus, type MeshEvent, type AgentId } from './types.js'

// ============================================================================
// ANSI Colors
// ============================================================================

const c = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
  red: '\x1b[31m',
}

function log(text: string, color: keyof typeof c = 'white') {
  console.log(`${c[color]}${text}${c.reset}`)
}

function logBanner() {
  console.log(`${c.bright}
  ╔═══════════════════════════════════════════════╗
  ║       Agent Mesh - Multi-Agent System        ║
  ║   Collaborative AI Task Orchestration      ║
  ╚═══════════════════════════════════════════════╝${c.reset}\n`)
}

// ============================================================================
// Agent Mesh Application
// ============================================================================

class AgentMeshApp {
  private mesh: MessageMesh
  private taskGraph: TaskGraph
  private executorManager: TaskExecutorManager
  private executionEngine: TaskExecutionEngine
  private agents: Map<string, Agent> = new Map()
  private criticAgent: CriticAgent | null = null
  private running = false

  constructor() {
    this.mesh = new MessageMesh()
    this.taskGraph = new TaskGraph()
    this.executorManager = new TaskExecutorManager()

    const taskContext: TaskContext = {
      mesh: this.mesh,
      getAgent: (id: AgentId) => this.mesh.getAgent(id),
    }

    this.executionEngine = new TaskExecutionEngine(this.executorManager, taskContext)
    this.setupDefaultAgents()
    this.setupEventHandlers()
    this.registerPlugins()
  }

  private setupDefaultAgents(): void {
    // Coordinator
    const coordinator = new Agent({
      name: 'Coordinator',
      role: 'coordinator',
      capabilities: { tools: ['task_create', 'task_assign'], languages: ['english'], maxConcurrency: 5 },
    })
    coordinator.onMessage('coordinate', async (msg: AgentMessage) => {
      const { action, params } = msg.payload as { action: string; params: unknown }
      return this.handleCoordination(action, params)
    })
    this.registerAgent(coordinator)

    // Executor
    const executor = new Agent({
      name: 'Executor',
      role: 'executor',
      capabilities: { tools: ['bash', 'file_read', 'file_write'], languages: ['english'], maxConcurrency: 3 },
    })
    executor.onMessage('execute', async (msg: AgentMessage) => {
      const { taskId } = msg.payload as { taskId: string }
      return await this.executeTask(taskId)
    })
    this.registerAgent(executor)

    // Planner
    const planner = new Agent({
      name: 'Planner',
      role: 'planner',
      capabilities: { tools: ['plan_create'], languages: ['english'], maxConcurrency: 1 },
    })
    planner.onMessage('plan', async (msg: AgentMessage) => {
      const { goal } = msg.payload as { goal: string }
      return this.createPlan(goal)
    })
    this.registerAgent(planner)

    // Critic (找茬专家)
    this.criticAgent = new CriticAgent({ name: 'Critic', critiqueLevel: 'strict' })
    this.registerAgent(this.criticAgent)

    // Researcher
    const researcher = new Agent({
      name: 'Researcher',
      role: 'researcher',
      capabilities: { tools: ['web_search', 'file_read'], languages: ['english'], maxConcurrency: 2 },
    })
    researcher.onMessage('research', async (msg: AgentMessage) => {
      const { query } = msg.payload as { query: string }
      return { findings: [`Research on: ${query}`, 'Finding 1', 'Finding 2'] }
    })
    this.registerAgent(researcher)

    remember(`Agent Mesh started at ${new Date().toISOString()}`, 8)
  }

  private registerAgent(agent: Agent): void {
    this.agents.set(agent.id, agent)
    this.mesh.register(agent)
    metrics.inc('agents_registered_total')
    metrics.inc('agents_active')
  }

  private registerPlugins(): void {
    pluginRegistry.register(loggerPlugin)
    pluginRegistry.register(securityPlugin)
  }

  private setupEventHandlers(): void {
    globalEventBus.subscribe('TASK_COMPLETED', (event: MeshEvent) => {
      log(`[TASK] ${event.payload.taskId} completed`, 'green')
    })
    globalEventBus.subscribe('TASK_FAILED', (event: MeshEvent) => {
      log(`[TASK] ${event.payload.taskId} failed: ${event.payload.error}`, 'red')
    })
    globalEventBus.subscribe('AGENT_REGISTERED', (event: MeshEvent) => {
      log(`[AGENT] ${event.payload.name} joined`, 'cyan')
    })
  }

  private async handleCoordination(action: string, params: unknown): Promise<unknown> {
    switch (action) {
      case 'status': return this.getStatus()
      case 'critique':
        if (this.criticAgent) {
          const { subject, context } = params as { subject: string; context?: string }
          return await this.criticAgent.generateCritique(subject, context)
        }
        return { error: 'Critic not available' }
      default:
        return { error: `Unknown action: ${action}` }
    }
  }

  private async executeTask(taskId: string): Promise<unknown> {
    const task = this.taskGraph.getTask(taskId)
    if (!task) return { error: 'Task not found' }

    this.taskGraph.updateTaskStatus(taskId, 'running')
    const result = await this.executionEngine.execute(task)

    if (result.success) {
      this.taskGraph.updateTaskStatus(taskId, 'completed', result.output)
    } else {
      this.taskGraph.updateTaskStatus(taskId, 'failed', undefined, result.error)
    }

    return result
  }

  createPlan(goal: string): unknown {
    const tasks = [
      { type: 'research' as const, input: { goal }, priority: 10 },
      { type: 'code_generate' as const, input: { goal }, priority: 8 },
      { type: 'code_review' as const, input: { goal }, priority: 6 },
      { type: 'test_write' as const, input: { goal }, priority: 7 },
      { type: 'document' as const, input: { goal }, priority: 4 },
    ]

    for (const task of tasks) {
      this.taskGraph.addTask(task)
    }

    recordDecision(`Plan created: ${goal}`, `${tasks.length} tasks`, 8)
    metrics.inc('plans_created')

    return {
      plan: this.taskGraph.createExecutionPlan(),
      tasks: this.taskGraph.getAllTasks(),
    }
  }

  getStatus() {
    return {
      mesh: this.mesh.getStats(),
      tasks: this.taskGraph.getStats(),
      memory: memory.getStats(),
      metrics: metrics.exportJSON(),
      plugins: pluginRegistry.getAll().map(p => ({ id: p.id, name: p.name, enabled: p.enabled })),
    }
  }

  async runInteractive(): Promise<void> {
    this.running = true
    logBanner()

    log('Agents:', 'cyan')
    for (const agent of this.agents.values()) {
      log(`  ${c.green}[${agent.role}]${c.reset} ${agent.name}`, 'gray')
    }
    console.log()

    const readline = await import('readline')
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const prompt = () => new Promise<string>(resolve => rl.question('mesh> ', resolve))

    while (this.running) {
      const input = await prompt()
      const trimmed = input.trim().toLowerCase()
      const parts = trimmed.split(/\s+/)
      const cmd = parts[0]

      if (cmd === 'quit' || cmd === 'exit') {
        log('Shutting down...\n', 'yellow')
        break
      }

      if (cmd === 'help') { this.printHelp(); continue }
      if (cmd === 'status') { console.log(this.getStatus()); continue }
      if (cmd === 'agents') { console.log(this.mesh.getStats()); continue }
      if (cmd === 'tasks') { console.log(this.taskGraph.getStats()); continue }
      if (cmd === 'memory') { console.log(memory.getStats()); continue }
      if (cmd === 'metrics') { console.log(metrics.exportJSON()); continue }
      if (cmd === 'plugins') { console.log(pluginRegistry.getAll()); continue }
      if (cmd === 'prometheus') { console.log(metrics.exportPrometheus()); continue }

      if (cmd === 'ready') {
        const ready = this.taskGraph.getReadyTasks()
        console.log(`Ready tasks: ${ready.length}`)
        ready.forEach(t => console.log(`  ${t.id}: ${t.type} (priority: ${t.priority})`))
        continue
      }

      if (cmd === 'critique') {
        const subject = parts.slice(1).join(' ')
        if (!subject) { log('Usage: critique <text>', 'yellow'); continue }
        if (this.criticAgent) {
          log('Critic analyzing...\n', 'yellow')
          const result = await this.criticAgent.generateCritique(subject)
          console.log(result.summary)
          console.log(`\n${result.critiques.length} issues found:`)
          result.critiques.forEach((crit, i) => {
            console.log(`  ${i + 1}. [${crit.severity.toUpperCase()}] ${crit.title}`)
            console.log(`     ${crit.description}`)
          })
        }
        continue
      }

      if (cmd === 'plan') {
        const goal = parts.slice(1).join(' ')
        if (!goal) { log('Usage: plan <goal>', 'yellow'); continue }
        log(`Creating plan for: ${goal}\n`, 'cyan')
        const result = this.createPlan(goal) as { tasks?: unknown[] }
        console.log(`Created ${(result.tasks || []).length} tasks`)
        continue
      }

      if (cmd === 'execute' || cmd === 'run') {
        const taskId = parts[1]
        if (!taskId) { log('Usage: execute <task-id>', 'yellow'); continue }
        log(`Executing task: ${taskId}\n`, 'cyan')
        const result = await this.executeTask(taskId)
        console.log('Result:', result)
        continue
      }

      if (cmd === 'exec') {
        // Execute bash command
        const command = parts.slice(1).join(' ')
        if (!command) { log('Usage: exec <command>', 'yellow'); continue }
        log(`Executing: ${command}\n`, 'gray')
        const { BashExecutor } = require('./executor.js')
        const bash = new BashExecutor()
        const result = await bash.execute(command)
        console.log(result.output || result.error)
        continue
      }

      if (cmd === 'events') {
        const recent = memory.getRecent(10)
        recent.forEach(e => console.log(`[${e.type}] ${e.content.slice(0, 80)}`))
        continue
      }

      if (cmd === 'reset') {
        metrics.reset()
        log('Metrics reset', 'gray')
        continue
      }

      if (trimmed) {
        log(`Unknown command: ${cmd}. Type 'help' for available commands.`, 'yellow')
      }
    }

    rl.close()
  }

  private printHelp(): void {
    console.log(`
${c.cyan}Agent Mesh Commands:${c.reset}

  ${c.green}Agent Commands:${c.reset}
    agents              Show all agents
    status              Show system status

  ${c.green}Task Commands:${c.reset}
    tasks               Show task statistics
    ready               Show tasks ready for execution
    execute <id>        Execute a task
    plan <goal>         Create execution plan

  ${c.green}Critic Agent (找茬):${c.reset}
    critique <text>     Send text to Critic for review
                        The Critic will find problems, edge cases,
                        security issues, and give harsh feedback

  ${c.green}System Commands:${c.reset}
    metrics             Show metrics JSON
    prometheus          Export Prometheus format
    plugins             Show loaded plugins
    events              Show recent events from memory
    reset               Reset metrics

  ${c.green}Utilities:${c.reset}
    exec <command>      Execute shell command
    help                Show this help
    quit                Exit

${c.yellow}Critic Agent Examples:${c.reset}
  mesh> critique This code handles all edge cases
  mesh> critique Our auth system is completely secure
  mesh> critique This solution is production-ready

${c.magenta}The Critic will REJECT your work if it finds critical issues!${c.reset}
`)
  }
}

// ============================================================================
// Main
// ============================================================================

async function main() {
  const app = new AgentMeshApp()

  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    console.log(`
Agent Mesh - Multi-Agent Orchestration Framework

Usage:
  node dist/index.js           Start interactive mode
  node dist/index.js --demo    Run demo

Agents:
  - Coordinator: Orchestrates tasks
  - Executor: Executes tasks
  - Planner: Creates plans
  - Critic: Reviews and finds problems (THE 找茬 AGENT)
  - Researcher: Gathers information

Commands:
  critique <text>  - Send to Critic for harsh review
  plan <goal>      - Create task execution plan
  exec <cmd>       - Execute shell command
  metrics          - Show system metrics
`)
    return
  }

  if (args.includes('--demo')) {
    log('Running demo...\n', 'cyan')
    const app = new AgentMeshApp()
    app.createPlan('Build REST API')
    console.log(app.getStatus())
    return
  }

  await app.runInteractive()
}

main().catch(console.error)
