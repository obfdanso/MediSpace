export interface SymptomLog {
  id: string
  symptom: string
  /** 1 (mild) to 10 (worst) */
  severity: number
  note: string | null
  happened_at: string
}

export interface SymptomSummary {
  symptom: string
  times: number
  average: number
  worst: number
  first: string
  last: string
}

/** One row per symptom, most frequent first. "Headache" and "headache " count as the same. */
export function summarise(logs: SymptomLog[]): SymptomSummary[] {
  const groups = new Map<string, SymptomLog[]>()
  for (const log of logs) {
    const key = log.symptom.trim().toLowerCase().replace(/\s+/g, ' ')
    groups.set(key, [...(groups.get(key) ?? []), log])
  }
  return [...groups.values()].map(group => {
    const byTime = [...group].sort((a, b) => Date.parse(a.happened_at) - Date.parse(b.happened_at))
    const total = group.reduce((sum, l) => sum + l.severity, 0)
    return {
      symptom: byTime[byTime.length - 1].symptom.trim(),
      times: group.length,
      average: Math.round((total / group.length) * 10) / 10,
      worst: Math.max(...group.map(l => l.severity)),
      first: byTime[0].happened_at,
      last: byTime[byTime.length - 1].happened_at,
    }
  }).sort((a, b) => b.times - a.times || b.worst - a.worst)
}
