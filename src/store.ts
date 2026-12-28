import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { del, get, set } from 'idb-keyval'
import type { AppData, Goal, Quadrant, Step } from './types'

type AppState = {
  data: AppData
  localMutations: boolean
  replacePending: boolean
  addGoal: (title: string, quadrant: Quadrant) => string
  renameGoal: (goalId: string, title: string) => void
  moveGoal: (goalId: string, quadrant: Quadrant) => void
  deleteGoal: (goalId: string) => void
  restoreGoal: (goal: Goal, index: number) => void
  addStep: (goalId: string, title: string) => void
  toggleStep: (goalId: string, stepId: string) => void
  setDueDate: (goalId: string, stepId: string, dueDate?: string) => void
  deleteStep: (goalId: string, stepId: string) => void
  restoreStep: (goalId: string, step: Step, index: number) => void
  replaceData: (data: AppData) => void
}

const now = () => new Date().toISOString()
const newId = () => crypto.randomUUID()

export const emptyData = (): AppData => ({ schemaVersion: 1, updatedAt: now(), goals: [] })

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isAppData(value: unknown): value is AppData {
  if (!isRecord(value) || value.schemaVersion !== 1 || typeof value.updatedAt !== 'string' || Number.isNaN(Date.parse(value.updatedAt)) || !Array.isArray(value.goals)) return false
  const goalIds = new Set<string>()
  const stepIds = new Set<string>()
  return value.goals.every((goal) => {
    if (!isRecord(goal) || typeof goal.id !== 'string' || goalIds.has(goal.id) || typeof goal.title !== 'string' || !goal.title.trim() || !['do', 'schedule', 'delegate', 'drop'].includes(String(goal.quadrant)) || typeof goal.createdAt !== 'number' || !Number.isFinite(goal.createdAt) || !Array.isArray(goal.steps)) return false
    goalIds.add(goal.id)
    return goal.steps.every((step) => {
      if (!isRecord(step) || typeof step.id !== 'string' || stepIds.has(step.id) || typeof step.title !== 'string' || !step.title.trim() || typeof step.done !== 'boolean') return false
      if (step.dueDate !== undefined && (typeof step.dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(step.dueDate) || Number.isNaN(Date.parse(`${step.dueDate}T00:00:00.000Z`)) || new Date(`${step.dueDate}T00:00:00.000Z`).toISOString().slice(0, 10) !== step.dueDate)) return false
      stepIds.add(step.id)
      return true
    })
  })
}

const indexedDbStorage = createJSONStorage<Pick<AppState, 'data'>>(() => ({
  getItem: async (key) => (await get<string>(key)) ?? null,
  setItem: async (key, value) => set(key, value),
  removeItem: async (key) => del(key),
}))

export const useAppStore = create<AppState>()(
  persist<AppState, [], [], Pick<AppState, 'data'>>(
    (setState) => ({
      data: emptyData(),
      localMutations: false,
      replacePending: false,
      addGoal: (title, quadrant) => {
        const id = newId()
        setState((state) => ({
          data: { ...state.data, updatedAt: now(), goals: [...state.data.goals, { id, title, quadrant, steps: [], createdAt: Date.now() }] },
          localMutations: true,
        }))
        return id
      },
      renameGoal: (goalId, title) => setState((state) => ({
        data: { ...state.data, updatedAt: now(), goals: state.data.goals.map((goal) => goal.id === goalId ? { ...goal, title } : goal) },
      })),
      moveGoal: (goalId, quadrant) => setState((state) => ({
        data: { ...state.data, updatedAt: now(), goals: state.data.goals.map((goal) => goal.id === goalId ? { ...goal, quadrant } : goal) },
      })),
      deleteGoal: (goalId) => setState((state) => ({
        data: { ...state.data, updatedAt: now(), goals: state.data.goals.filter((goal) => goal.id !== goalId) },
      })),
      restoreGoal: (goal, index) => setState((state) => {
        const goals = [...state.data.goals]
        goals.splice(Math.min(index, goals.length), 0, goal)
        return { data: { ...state.data, updatedAt: now(), goals } }
      }),
      addStep: (goalId, title) => setState((state) => ({
        data: {
          ...state.data,
          updatedAt: now(),
          goals: state.data.goals.map((goal) => goal.id === goalId ? { ...goal, steps: [...goal.steps, { id: newId(), title, done: false }] } : goal),
        },
      })),
      toggleStep: (goalId, stepId) => setState((state) => ({
        data: {
          ...state.data,
          updatedAt: now(),
          goals: state.data.goals.map((goal) => goal.id === goalId ? {
            ...goal,
            steps: goal.steps.map((step) => step.id === stepId ? { ...step, done: !step.done } : step),
          } : goal),
        },
      })),
      setDueDate: (goalId, stepId, dueDate) => setState((state) => ({
        data: {
          ...state.data,
          updatedAt: now(),
          goals: state.data.goals.map((goal) => goal.id === goalId ? {
            ...goal,
            steps: goal.steps.map((step) => {
              if (step.id !== stepId) return step
              const { dueDate: _old, ...withoutDate } = step
              return dueDate ? { ...withoutDate, dueDate } : withoutDate
            }),
          } : goal),
        },
      })),
      deleteStep: (goalId, stepId) => setState((state) => ({
        data: {
          ...state.data,
          updatedAt: now(),
          goals: state.data.goals.map((goal) => goal.id === goalId ? { ...goal, steps: goal.steps.filter((step) => step.id !== stepId) } : goal),
        },
      })),
      restoreStep: (goalId, step, index) => setState((state) => ({
        data: {
          ...state.data,
          updatedAt: now(),
          goals: state.data.goals.map((goal) => {
            if (goal.id !== goalId) return goal
            const steps = [...goal.steps]
            steps.splice(Math.min(index, steps.length), 0, step)
            return { ...goal, steps }
          }),
        },
      })),
      replaceData: (data) => setState({ data: { ...data, updatedAt: now() }, localMutations: true, replacePending: true }),
    }),
    {
      name: 'mindmapper-app',
      version: 1,
      storage: indexedDbStorage,
      partialize: (state) => ({ data: state.data }),
      migrate: (persisted) => {
        if (isRecord(persisted) && isAppData(persisted.data)) return { data: persisted.data }
        return { data: emptyData() }
      },
      merge: (persisted, current) => {
        if (persisted === undefined || persisted === null) return { ...current, localMutations: false, replacePending: false }
        if (!isRecord(persisted) || !isAppData(persisted.data)) {
          console.error('Stored MindMapper data is invalid; ignoring the stored copy.')
          return { ...current, localMutations: false, replacePending: false }
        }
        const storedData = persisted.data
        if (current.replacePending) return { ...current, localMutations: false, replacePending: false }
        if (!current.localMutations) return { ...current, data: storedData }
        const newGoals = current.data.goals.filter((goal) => !storedData.goals.some((storedGoal) => storedGoal.id === goal.id))
        return {
          ...current,
          data: { ...storedData, updatedAt: current.data.updatedAt, goals: [...storedData.goals, ...newGoals] },
          localMutations: false,
        }
      },
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.error('MindMapper could not restore local data.', error)
      },
    },
  ),
)
