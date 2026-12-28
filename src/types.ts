export const QUADRANTS = ['do', 'schedule', 'delegate', 'drop'] as const

export type Quadrant = (typeof QUADRANTS)[number]
export type Step = { id: string; title: string; done: boolean; dueDate?: string }
export type Goal = {
  id: string
  title: string
  quadrant: Quadrant
  steps: Step[]
  createdAt: number
}
export type AppData = { schemaVersion: 1; updatedAt: string; goals: Goal[] }

export const QUADRANT_META: Record<Quadrant, { name: string; empty: string; color: string }> = {
  do: { name: 'Do Now', empty: 'What has to happen this week?', color: '#6EE7B7' },
  schedule: { name: 'Schedule', empty: 'What matters but can wait?', color: '#60A5FA' },
  delegate: { name: 'Delegate', empty: "What's urgent but not yours?", color: '#FBBF24' },
  drop: { name: 'Drop', empty: 'What can you let go?', color: '#717985' },
}
