/**
 * Metrics - System monitoring and metrics collection
 *
 * Provides:
 * - Counter, Gauge, Histogram metrics
 * - Prometheus-compatible export
 * - Event tracking
 */

import { globalEventBus, type MeshEvent } from './types.js'

// ============================================================================
// Metric Types
// ============================================================================

export interface MetricSample {
  name: string
  value: number
  labels: Record<string, string>
  timestamp: number
}

export interface Counter {
  name: string
  description?: string
  labels?: string[]
}

export interface Gauge {
  name: string
  description?: string
  labels?: string[]
}

export interface Histogram {
  name: string
  description?: string
  buckets?: number[]
  labels?: string[]
}

// ============================================================================
// Metrics Collector
// ============================================================================

class MetricsCollector {
  private counters: Map<string, number> = new Map()
  private gauges: Map<string, number> = new Map()
  private histograms: Map<string, number[]> = new Map()
  private samples: MetricSample[] = []
  private readonly maxSamples = 1000

  // Counter operations
  inc(name: string, value = 1, labels: Record<string, string> = {}): void {
    const key = this.makeKey(name, labels)
    const current = this.counters.get(key) || 0
    this.counters.set(key, current + value)
    this.addSample(name, current + value, labels)
  }

  // Counter decrement
  dec(name: string, value = 1, labels: Record<string, string> = {}): void {
    this.inc(name, -value, labels)
  }

  // Gauge operations
  set(name: string, value: number, labels: Record<string, string> = {}): void {
    const key = this.makeKey(name, labels)
    this.gauges.set(key, value)
    this.addSample(name, value, labels)
  }

  // Histogram operations
  observe(name: string, value: number, labels: Record<string, string> = {}): void {
    const key = this.makeKey(name, labels)
    const values = this.histograms.get(key) || []
    values.push(value)
    if (values.length > 100) values.shift()
    this.histograms.set(key, values)
    this.addSample(name, value, labels)
  }

  // Get counter value
  getCounter(name: string, labels: Record<string, string> = {}): number {
    return this.counters.get(this.makeKey(name, labels)) || 0
  }

  // Get gauge value
  getGauge(name: string, labels: Record<string, string> = {}): number {
    return this.gauges.get(this.makeKey(name, labels)) || 0
  }

  // Get histogram stats
  getHistogramStats(name: string, labels: Record<string, string> = {}): {
    count: number
    sum: number
    avg: number
    min: number
    max: number
    p50: number
    p95: number
    p99: number
  } {
    const values = this.histograms.get(this.makeKey(name, labels)) || []
    if (values.length === 0) {
      return { count: 0, sum: 0, avg: 0, min: 0, max: 0, p50: 0, p95: 0, p99: 0 }
    }

    const sorted = [...values].sort((a, b) => a - b)
    const sum = values.reduce((a, b) => a + b, 0)

    return {
      count: values.length,
      sum,
      avg: sum / values.length,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      p50: sorted[Math.floor(sorted.length * 0.5)],
      p95: sorted[Math.floor(sorted.length * 0.95)],
      p99: sorted[Math.floor(sorted.length * 0.99)],
    }
  }

  // Export in Prometheus format
  exportPrometheus(): string {
    const lines: string[] = ['# Agent Mesh Metrics', '# Generated at ' + new Date().toISOString(), '']

    // Counters
    lines.push('# HELP counter Counter metric')
    lines.push('# TYPE counter counter')
    for (const [key, value] of this.counters) {
      const [name, labelsStr] = this.parseKey(key)
      lines.push(`${name}${labelsStr} ${value}`)
    }

    // Gauges
    lines.push('')
    lines.push('# HELP gauge Gauge metric')
    lines.push('# TYPE gauge gauge')
    for (const [key, value] of this.gauges) {
      const [name, labelsStr] = this.parseKey(key)
      lines.push(`${name}${labelsStr} ${value}`)
    }

    // Histograms
    lines.push('')
    lines.push('# HELP histogram Histogram metric')
    lines.push('# TYPE histogram histogram')
    for (const [key, values] of this.histograms) {
      const [name, labelsStr] = this.parseKey(key)
      const stats = this.getHistogramStatsFromValues(values)

      lines.push(`${name}_count${labelsStr} ${stats.count}`)
      lines.push(`${name}_sum${labelsStr} ${stats.sum}`)
      lines.push(`${name}_avg${labelsStr} ${stats.avg}`)
      lines.push(`${name}_min${labelsStr} ${stats.min}`)
      lines.push(`${name}_max${labelsStr} ${stats.max}`)
      lines.push(`${name}_p50${labelsStr} ${stats.p50}`)
      lines.push(`${name}_p95${labelsStr} ${stats.p95}`)
      lines.push(`${name}_p99${labelsStr} ${stats.p99}`)
    }

    return lines.join('\n')
  }

  // Get all metrics as JSON
  exportJSON(): object {
    return {
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms: Object.fromEntries(
        [...this.histograms.entries()].map(([k, v]) => [k, this.getHistogramStatsFromValues(v)])
      ),
      samples: this.samples.slice(-100),
    }
  }

  // Clear all metrics
  reset(): void {
    this.counters.clear()
    this.gauges.clear()
    this.histograms.clear()
    this.samples = []
  }

  // Helper methods
  private makeKey(name: string, labels: Record<string, string>): string {
    const labelStr = Object.entries(labels)
      .map(([k, v]) => `${k}="${v}"`)
      .join(',')
    return labelStr ? `${name}{${labelStr}}` : name
  }

  private parseKey(key: string): [string, string] {
    const match = key.match(/^(.+?)\{(.*)\}$/)
    if (match) {
      const labels = match[2]
        .split(',')
        .map((l) => {
          const [k, v] = l.split('=')
          return [k!, v!.replace(/"/g, '')]
        })
      return [match[1], `{${labels.map(([k, v]) => `${k}="${v}"`).join(',')}}`]
    }
    return [key, '']
  }

  private addSample(name: string, value: number, labels: Record<string, string>): void {
    this.samples.push({
      name,
      value,
      labels,
      timestamp: Date.now(),
    })
    if (this.samples.length > this.maxSamples) {
      this.samples.shift()
    }
  }

  private getHistogramStatsFromValues(values: number[]): ReturnType<typeof this.getHistogramStats> {
    if (values.length === 0) {
      return { count: 0, sum: 0, avg: 0, min: 0, max: 0, p50: 0, p95: 0, p99: 0 }
    }
    const sorted = [...values].sort((a, b) => a - b)
    const sum = values.reduce((a, b) => a + b, 0)
    return {
      count: values.length,
      sum,
      avg: sum / values.length,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      p50: sorted[Math.floor(sorted.length * 0.5)],
      p95: sorted[Math.floor(sorted.length * 0.95)],
      p99: sorted[Math.floor(sorted.length * 0.99)],
    }
  }
}

// Singleton
export const metrics = new MetricsCollector()

// ============================================================================
// Auto-instrumentation via Event Bus
// ============================================================================

globalEventBus.subscribe('TASK_CREATED', () => {
  metrics.inc('tasks_created_total')
})

globalEventBus.subscribe('TASK_COMPLETED', () => {
  metrics.inc('tasks_completed_total')
})

globalEventBus.subscribe('TASK_FAILED', () => {
  metrics.inc('tasks_failed_total')
})

globalEventBus.subscribe('AGENT_REGISTERED', () => {
  metrics.inc('agents_registered_total')
  metrics.inc('agents_active')
})

globalEventBus.subscribe('AGENT_UNREGISTERED', () => {
  metrics.inc('agents_unregistered_total')
  metrics.dec('agents_active')
})

globalEventBus.subscribe('MESSAGE_SENT', () => {
  metrics.inc('messages_sent_total')
})
