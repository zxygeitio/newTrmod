# Agent Mesh - Multi-Agent Orchestration Framework

A lightweight multi-agent orchestration framework based on Claude Code's architecture, designed for collaborative AI task execution.

## Features

- **Multi-Agent System**: Coordinator, Executor, Planner, Researcher, and **Critic** agents
- **Task Graph (DAG)**: Directed Acyclic Graph for task orchestration with dependency management
- **Message Mesh**: Point-to-point and broadcast communication between agents
- **Memory Store**: Persistent context across sessions with fact/decision/learning storage
- **Metrics Collection**: Prometheus-compatible metrics export
- **Plugin System**: Extensible hook-based event system

## The Critic Agent (找茬专家)

The Critic agent is your harshest reviewer - it finds problems, questions assumptions, and **rejects inadequate solutions**.

```
mesh> critique This code handles all edge cases properly
REJECTED: Found 4 critical and 3 high severity issues.

Critiques:
  - [CRITICAL] Logic Error: You have an off-by-one error
  - [CRITICAL] Assumption: Have you verified this?
  - [HIGH] Security Vulnerability: SQL injection possible
  ...
```

## Agents

| Agent | Role | Description |
|-------|------|-------------|
| Coordinator | orchestrator | Orchestrates tasks across agents |
| Executor | executor | Executes actual tasks |
| Planner | planner | Creates execution plans |
| Researcher | researcher | Gathers information |
| **Critic** | **reviewer** | **Finds problems and rejects bad work** |

## Installation

```bash
npm install
npm run build
```

## Usage

```bash
# Interactive mode
node dist/index.js

# Commands
mesh> critique <text>    # Send to Critic for harsh review
mesh> plan <goal>       # Create execution plan
mesh> exec <command>    # Execute shell command
mesh> metrics           # Show system metrics
mesh> prometheus        # Export Prometheus format
```

## Architecture

```
src/
├── types.ts        # Core type definitions
├── agent.ts        # Agent + MessageMesh
├── taskGraph.ts    # DAG task orchestration
├── executor.ts     # Task execution engine
├── memory.ts       # Persistent memory
├── metrics.ts      # Monitoring
├── plugins.ts      # Plugin system
├── agents/
│   └── critic.ts  # The "找茬" agent
└── index.ts       # CLI entry
```

## Critic Agent

The Critic agent provides brutal but fair code review:

- **Edge Cases**: Empty inputs, large data, null/undefined
- **Assumptions**: Questions unverified claims
- **Adequacy**: Proof-of-concept vs production
- **Performance**: Complexity, scalability
- **Security**: Injections, XSS, auth issues
- **Logic**: Flaws, off-by-one, wrong conditions

**Verdict Levels**: `pass` / `needs_work` / `fail`

## License

MIT
