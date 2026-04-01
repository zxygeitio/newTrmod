/**
 * Memory Stream - Persistent context across sessions
 *
 * Provides:
 * - Fact storage with importance scoring
 * - Decision logging
 * - Learning from past interactions
 * - Memory consolidation and retrieval
 */

import {
  type MemoryEntry,
  type MemoryType,
  type MemorySnapshot,
  globalEventBus,
} from './types.js'

// ============================================================================
// Memory Store
// ============================================================================

export class MemoryStore {
  private entries: Map<string, MemoryEntry> = new Map()
  private index: Map<MemoryType, Set<string>> = new Map()
  private indexByTag: Map<string, Set<string>> = new Map()
  private readonly maxEntries = 10000
  private readonly defaultTTL = 7 * 24 * 60 * 60 * 1000  // 7 days

  // Add a memory entry
  add(config: {
    type: MemoryType
    content: string
    importance?: number
    tags?: string[]
    ttl?: number
  }): MemoryEntry {
    const id = `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`

    const entry: MemoryEntry = {
      id,
      type: config.type,
      content: config.content,
      importance: config.importance ?? 5,
      createdAt: Date.now(),
      expiresAt: config.ttl ? Date.now() + config.ttl : Date.now() + this.defaultTTL,
      tags: config.tags || [],
    }

    // Store entry
    this.entries.set(id, entry)

    // Update indexes
    this.addToIndex(this.index, config.type, id)
    for (const tag of entry.tags) {
      this.addToIndex(this.indexByTag, tag, id)
    }

    // Cleanup if needed
    if (this.entries.size > this.maxEntries) {
      this.consolidate()
    }

    globalEventBus.publish({
      type: 'MEMORY_ENTRY_ADDED',
      timestamp: Date.now(),
      source: 'system',
      payload: { id, type: config.type },
    })

    return entry
  }

  // Get entry by ID
  get(id: string): MemoryEntry | undefined {
    const entry = this.entries.get(id)
    if (entry && entry.expiresAt && Date.now() > entry.expiresAt) {
      this.delete(id)
      return undefined
    }
    return entry
  }

  // Search memories by content
  search(query: string, limit = 10): MemoryEntry[] {
    const lowerQuery = query.toLowerCase()
    const results: Array<{ entry: MemoryEntry; score: number }> = []

    for (const entry of this.entries.values()) {
      if (entry.expiresAt && Date.now() > entry.expiresAt) continue

      const content = entry.content.toLowerCase()
      let score = 0

      // Exact match
      if (content === lowerQuery) score = 100
      // Contains
      else if (content.includes(lowerQuery)) score = 50
      // Word overlap
      else {
        const queryWords = lowerQuery.split(/\s+/)
        const contentWords = content.split(/\s+/)
        const overlap = queryWords.filter(w => contentWords.includes(w)).length
        score = (overlap / queryWords.length) * 30
      }

      // Boost by importance
      score += entry.importance * 2

      if (score > 0) {
        results.push({ entry, score })
      }
    }

    return results
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(r => r.entry)
  }

  // Get memories by type
  getByType(type: MemoryType, limit = 50): MemoryEntry[] {
    const ids = this.index.get(type) || new Set()
    const results: MemoryEntry[] = []

    for (const id of ids) {
      const entry = this.get(id)
      if (entry) results.push(entry)
    }

    return results.slice(0, limit)
  }

  // Get recent memories
  getRecent(limit = 20): MemoryEntry[] {
    return Array.from(this.entries.values())
      .filter(e => !e.expiresAt || Date.now() <= e.expiresAt)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
  }

  // Update importance
  updateImportance(id: string, importance: number): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false
    entry.importance = Math.max(0, Math.min(10, importance))
    return true
  }

  // Delete entry
  delete(id: string): boolean {
    const entry = this.entries.get(id)
    if (!entry) return false

    this.entries.delete(id)
    this.removeFromIndex(this.index, entry.type, id)
    for (const tag of entry.tags) {
      this.removeFromIndex(this.indexByTag, tag, id)
    }

    return true
  }

  // Create snapshot for session
  createSnapshot(config?: {
    types?: MemoryType[]
    tags?: string[]
    limit?: number
  }): MemorySnapshot {
    let entries = Array.from(this.entries.values())
      .filter(e => !e.expiresAt || Date.now() <= e.expiresAt)

    if (config?.types) {
      entries = entries.filter(e => config.types!.includes(e.type))
    }

    if (config?.tags) {
      entries = entries.filter(e => e.tags.some(t => config.tags!.includes(t)))
    }

    if (config?.limit) {
      entries = entries.sort((a, b) => b.importance - a.importance).slice(0, config.limit)
    }

    const summary = this.generateSummary(entries)

    return {
      entries,
      summary,
      lastUpdated: Date.now(),
    }
  }

  // Consolidate memories (remove low importance, old entries)
  private consolidate(): void {
    const now = Date.now()
    const toDelete: string[] = []

    // Find entries to delete
    for (const [id, entry] of this.entries) {
      // Expired
      if (entry.expiresAt && now > entry.expiresAt) {
        toDelete.push(id)
        continue
      }

      // Low importance and old
      if (entry.importance < 3 && now - entry.createdAt > 24 * 60 * 60 * 1000) {
        toDelete.push(id)
        continue
      }
    }

    // Delete up to 10% of storage
    const maxDelete = Math.ceil(this.entries.size * 0.1)
    for (let i = 0; i < Math.min(toDelete.length, maxDelete); i++) {
      this.delete(toDelete[i])
    }
  }

  // Generate summary of memories
  private generateSummary(entries: MemoryEntry[]): string {
    const byType = new Map<MemoryType, number>()
    for (const entry of entries) {
      byType.set(entry.type, (byType.get(entry.type) || 0) + 1)
    }

    const facts = byType.get('fact') || 0
    const decisions = byType.get('decision') || 0
    const learnings = byType.get('learning') || 0
    const errors = byType.get('error') || 0

    return `Memory Summary: ${entries.length} entries | ${facts} facts | ${decisions} decisions | ${learnings} learnings | ${errors} errors`
  }

  // Helper methods
  private addToIndex(index: Map<string, Set<string>>, key: string, id: string): void {
    if (!index.has(key)) {
      index.set(key, new Set())
    }
    index.get(key)!.add(id)
  }

  private removeFromIndex(index: Map<string, Set<string>>, key: string, id: string): void {
    const set = index.get(key)
    if (set) {
      set.delete(id)
      if (set.size === 0) index.delete(key)
    }
  }

  // Get statistics
  getStats() {
    const now = Date.now()
    const entries = Array.from(this.entries.values())

    return {
      totalEntries: entries.length,
      byType: entries.reduce((acc, e) => {
        acc[e.type] = (acc[e.type] || 0) + 1
        return acc
      }, {} as Record<string, number>),
      averageImportance: entries.reduce((sum, e) => sum + e.importance, 0) / entries.length || 0,
      expiredEntries: entries.filter(e => e.expiresAt && now > e.expiresAt).length,
    }
  }
}

// ============================================================================
// Convenience Functions
// ============================================================================

export const memory = new MemoryStore()

// Quick add functions
export function remember(content: string, importance = 5): MemoryEntry {
  return memory.add({ type: 'fact', content, importance })
}

export function recordDecision(content: string, reason: string, importance = 7): MemoryEntry {
  return memory.add({
    type: 'decision',
    content: `${content}\nReason: ${reason}`,
    importance,
    tags: ['decision'],
  })
}

export function learn(lesson: string, context: string, importance = 6): MemoryEntry {
  return memory.add({
    type: 'learning',
    content: `Lesson: ${lesson}\nContext: ${context}`,
    importance,
    tags: ['learning'],
  })
}

export function rememberError(error: string, context: string, severity: 'low' | 'medium' | 'high' | 'critical' = 'medium'): MemoryEntry {
  const importance = severity === 'critical' ? 10 : severity === 'high' ? 8 : severity === 'medium' ? 5 : 3
  return memory.add({
    type: 'error',
    content: `Error: ${error}\nContext: ${context}`,
    importance,
    tags: ['error', severity],
  })
}
