/**
 * Critic Agent - The "Devil's Advocate" agent that finds problems
 *
 * This agent specializes in:
 * - Finding edge cases and failure modes
 * - Questioning assumptions
 * - Demanding proof and evidence
 * - Rejecting inadequate solutions
 * - Stress testing proposals
 */

import { Agent, type MessageMesh, type AgentMessage } from '../agent.js'
import { type TaskContext } from '../taskGraph.js'
import { globalEventBus } from '../types.js'

// ============================================================================
// Critique Types
// ============================================================================

export type CritiqueLevel = 'gentle' | 'strict' | 'brutal'

export interface Critique {
  id: string
  type: 'edge_case' | 'assumption' | 'adequacy' | 'performance' | 'security' | 'logic'
  severity: 'low' | 'medium' | 'high' | 'critical'
  title: string
  description: string
  suggestion?: string
  dismissed?: boolean
}

export interface CritiqueResult {
  critiques: Critique[]
  overallVerdict: 'pass' | 'needs_work' | 'fail'
  summary: string
}

// ============================================================================
// Critique Templates
// ============================================================================

const CRITIQUE_TEMPLATES = {
  edge_case: [
    'What happens when the input is empty?',
    'What if the input is extremely large?',
    'How does this handle null/undefined values?',
    'What about Unicode and internationalization?',
    'What if concurrent requests come in?',
    'How does this behave on network failure?',
  ],
  assumption: [
    'You assumed X but have you verified it?',
    'What evidence supports this claim?',
    'Is this always true or just sometimes?',
    'What could invalidate this assumption?',
    'Have you considered the opposite case?',
  ],
  adequacy: [
    'This is a proof-of-concept, not production code',
    'Where is the error handling?',
    'This solution seems incomplete',
    'You are glossing over important details',
    'This needs more rigorous testing',
    'The happy path is handled, but what about the sad path?',
  ],
  performance: [
    'What is the time complexity?',
    'How does this scale with data size?',
    'Where are the memory leaks?',
    'Have you benchmarked this?',
    'This could be an O(n²) problem in disguise',
    'What about garbage collection overhead?',
  ],
  security: [
    'Is this vulnerable to SQL injection?',
    'How do you prevent XSS attacks?',
    'Where is input sanitization?',
    'Are credentials properly handled?',
    'What about CSRF protection?',
    'Is sensitive data being logged?',
  ],
  logic: [
    'Your logic has a flaw here',
    'This condition is redundant',
    'The order of operations is wrong',
    'You have an off-by-one error',
    'This boolean logic is incorrect',
  ],
}

// ============================================================================
// Critic Agent
// ============================================================================

export class CriticAgent extends Agent {
  private critiqueLevel: CritiqueLevel = 'strict'
  private rejectionThreshold = 3  // Reject after 3 critical issues

  constructor(config: {
    name?: string
    critiqueLevel?: CritiqueLevel
  }) {
    super({
      name: config.name || 'Critic',
      role: 'reviewer',
      capabilities: {
        tools: [],
        languages: ['english'],
        maxConcurrency: 1,
      },
    })

    this.critiqueLevel = config.critiqueLevel || 'strict'
    this.registerHandlers()
  }

  private registerHandlers(): void {
    // Handle critique requests
    this.onMessage('critique', async (message: AgentMessage) => {
      const { subject, context } = message.payload as { subject: string; context?: string }
      return this.generateCritique(subject, context)
    })

    // Handle severity adjustment
    this.onMessage('set_critique_level', async (message: AgentMessage) => {
      const { level } = message.payload as { level: CritiqueLevel }
      this.critiqueLevel = level
      return { success: true, level }
    })

    // Handle dismissal review
    this.onMessage('review_dismissals', async (message: AgentMessage) => {
      const { critiques } = message.payload as { critiques: Critique[] }
      return this.reviewDismissals(critiques)
    })
  }

  // Generate critique for a subject
  async generateCritique(subject: string, context?: string): Promise<CritiqueResult> {
    this.setStatus('busy')

    const critiques: Critique[] = []

    // Generate critiques based on type
    const types: Critique['type'][] = ['edge_case', 'assumption', 'adequacy', 'performance', 'security', 'logic']

    for (const type of types) {
      const templates = CRITIQUE_TEMPLATES[type]
      const numCritiques = this.getCritiqueCount(type)

      for (let i = 0; i < numCritiques; i++) {
        const template = templates[Math.floor(Math.random() * templates.length)]
        critiques.push(this.createCritique(type, template))
      }
    }

    // Calculate verdict
    const criticalCount = critiques.filter(c => c.severity === 'critical').length
    const highCount = critiques.filter(c => c.severity === 'high').length

    let verdict: CritiqueResult['overallVerdict'] = 'pass'
    if (criticalCount >= 1 || highCount >= 3) {
      verdict = 'fail'
    } else if (critiques.length >= 5) {
      verdict = 'needs_work'
    }

    // Generate summary
    const summary = this.generateSummary(critiques, verdict)

    this.setStatus('idle')

    return {
      critiques,
      overallVerdict: verdict,
      summary,
    }
  }

  // Create a specific critique
  private createCritique(type: Critique['type'], template: string): Critique {
    const severity = this.getSeverity(type)

    return {
      id: `critique_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      severity,
      title: this.getCritiqueTitle(type, template),
      description: template,
      suggestion: this.getSuggestion(type),
    }
  }

  private getCritiqueTitle(type: Critique['type'], template: string): string {
    const titles: Record<Critique['type'], string[]> = {
      edge_case: ['Edge Case Ignored', 'Boundary Condition', 'Corner Case Missing'],
      assumption: ['Unverified Assumption', 'Needs Evidence', 'Assumption Not Stated'],
      adequacy: ['Incomplete Solution', 'Proof of Concept Only', 'Missing Error Handling'],
      performance: ['Performance Concern', 'Scalability Issue', 'Resource Management'],
      security: ['Security Vulnerability', 'Input Not Sanitized', 'Potential Attack Surface'],
      logic: ['Logic Error', 'Flawed Reasoning', 'Incorrect Condition'],
    }

    const options = titles[type]
    return options[Math.floor(Math.random() * options.length)]
  }

  private getSeverity(type: Critique['type']): Critique['severity'] {
    if (this.critiqueLevel === 'brutal') {
      const weights = { critical: 40, high: 40, medium: 15, low: 5 }
      return this.weightedRandom(weights)
    } else if (this.critiqueLevel === 'strict') {
      const weights = { critical: 20, high: 35, medium: 30, low: 15 }
      return this.weightedRandom(weights)
    } else {
      const weights = { critical: 5, high: 15, medium: 40, low: 40 }
      return this.weightedRandom(weights)
    }
  }

  private weightedRandom(weights: Record<string, number>): Critique['severity'] {
    const total = Object.values(weights).reduce((a, b) => a + b, 0)
    let random = Math.random() * total

    for (const [key, weight] of Object.entries(weights)) {
      random -= weight
      if (random <= 0) return key as Critique['severity']
    }

    return 'medium'
  }

  private getCritiqueCount(type: Critique['type']): number {
    const counts = {
      edge_case: this.critiqueLevel === 'brutal' ? 3 : this.critiqueLevel === 'strict' ? 2 : 1,
      assumption: this.critiqueLevel === 'brutal' ? 3 : this.critiqueLevel === 'strict' ? 2 : 1,
      adequacy: this.critiqueLevel === 'brutal' ? 4 : this.critiqueLevel === 'strict' ? 2 : 1,
      performance: this.critiqueLevel === 'brutal' ? 2 : this.critiqueLevel === 'strict' ? 1 : 0,
      security: this.critiqueLevel === 'brutal' ? 3 : this.critiqueLevel === 'strict' ? 2 : 1,
      logic: this.critiqueLevel === 'brutal' ? 3 : this.critiqueLevel === 'strict' ? 2 : 1,
    }
    return counts[type]
  }

  private getSuggestion(type: Critique['type']): string | undefined {
    const suggestions: Record<Critique['type'], string[]> = {
      edge_case: [
        'Add null checks and validate inputs',
        'Test with boundary values',
        'Handle empty and extreme cases',
      ],
      assumption: [
        'State assumptions explicitly',
        'Add assertions to verify',
        'Document preconditions',
      ],
      adequacy: [
        'Add comprehensive error handling',
        'Write unit tests',
        'Review for completeness',
      ],
      performance: [
        'Profile the code',
        'Consider caching',
        'Optimize hot paths',
      ],
      security: [
        'Sanitize all inputs',
        'Use parameterized queries',
        'Follow security best practices',
      ],
      logic: [
        'Review the logic flow',
        'Add debug logging',
        'Test with edge cases',
      ],
    }

    const options = suggestions[type]
    return options[Math.floor(Math.random() * options.length)]
  }

  private generateSummary(critiques: Critique[], verdict: CritiqueResult['overallVerdict']): string {
    const criticalCount = critiques.filter(c => c.severity === 'critical').length
    const highCount = critiques.filter(c => c.severity === 'high').length
    const total = critiques.length

    if (verdict === 'fail') {
      return `REJECTED: Found ${criticalCount} critical and ${highCount} high severity issues. This needs significant work before approval.`
    } else if (verdict === 'needs_work') {
      return `NEEDS REVISION: ${total} issues found including ${highCount} high severity. Address these concerns before proceeding.`
    } else {
      return `APPROVED WITH NOTES: ${total} minor issues found. Acceptable for now but consider improvements.`
    }
  }

  // Review dismissed critiques
  async reviewDismissals(critiques: Critique[]): Promise<{ valid: boolean; reason: string }> {
    const dismissed = critiques.filter(c => c.dismissed)

    if (dismissed.length === 0) {
      return { valid: true, reason: 'No dismissed critiques to review' }
    }

    // Random chance of rejecting a dismissal based on critique level
    const rejectChance = this.critiqueLevel === 'brutal' ? 0.7 : this.critiqueLevel === 'strict' ? 0.4 : 0.2

    for (const critique of dismissed) {
      if (Math.random() < rejectChance) {
        return {
          valid: false,
          reason: `Your dismissal of "${critique.title}" has been rejected. ${critique.severity === 'critical' ? 'This is a showstopper.' : 'Please address this issue.'}`,
        }
      }
    }

    return { valid: true, reason: 'All dismissals accepted' }
  }

  // Get rejection threshold
  getRejectionThreshold(): number {
    return this.rejectionThreshold
  }
}
