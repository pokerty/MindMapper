import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check, ChevronRight, Ellipsis, Minus, Plus, Target, Wind, X,
} from 'lucide-react'
import { isAppData, useAppStore } from './store'
import { QUADRANTS, QUADRANT_META, type AppData, type Goal, type Quadrant, type Step } from './types'

type TelegramWindow = Window & {
  Telegram?: {
    WebApp?: {
      ready?: () => void
      expand?: () => void
      disableVerticalSwipes?: () => void
      setHeaderColor?: (color: string) => void
      setBackgroundColor?: (color: string) => void
    }
  }
}

type FocusItem = { goal: Goal; step: Step; quadrantOrder: number; goalOrder: number; stepOrder: number }
type ToastState = { message: string; undo?: () => void }

const EMPTY_COPY: Record<Quadrant, string> = {
  do: 'What has to happen this week?',
  schedule: 'What matters but can wait?',
  delegate: "What's urgent but not yours?",
  drop: 'What can you let go?',
}

function todayString() {
  const date = new Date()
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

function dateLabel(value: string) {
  if (value === todayString()) return 'Today'
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const tomorrowLocal = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  if (value === tomorrowLocal) return 'Tomorrow'
  return new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

function FocusOverlay({ goals, onClose, onToast }: { goals: Goal[]; onClose: () => void; onToast: (toast: ToastState) => void }) {
  const toggleStep = useAppStore((state) => state.toggleStep)
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set())
  const [minutes, setMinutes] = useState(25)
  const [remaining, setRemaining] = useState(25 * 60)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [finished, setFinished] = useState(false)

  const queue = useMemo(() => {
    const items: FocusItem[] = []
    goals.forEach((goal, goalOrder) => {
      const quadrantOrder = QUADRANTS.indexOf(goal.quadrant)
      goal.steps.forEach((step, stepOrder) => {
        if (!step.done) items.push({ goal, step, quadrantOrder, goalOrder, stepOrder })
      })
    })
    return items.sort((a, b) => {
      const aSkipped = skipped.has(a.step.id) ? 1 : 0
      const bSkipped = skipped.has(b.step.id) ? 1 : 0
      return aSkipped - bSkipped ||
        a.quadrantOrder - b.quadrantOrder ||
        (a.step.dueDate ?? '9999-12-31').localeCompare(b.step.dueDate ?? '9999-12-31') ||
        a.goalOrder - b.goalOrder ||
        a.stepOrder - b.stepOrder
    })
  }, [goals, skipped])
  const current = queue[0]

  useEffect(() => {
    setMinutes(25)
    setRemaining(25 * 60)
    setEndsAt(null)
    setFinished(false)
  }, [current?.step.id])

  useEffect(() => {
    if (endsAt === null) return
    const tick = () => {
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setRemaining(next)
      if (next === 0) {
        setEndsAt(null)
        setFinished(true)
        onToast({ message: 'Focus timer complete' })
      }
    }
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [endsAt, onToast])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.key === 'Escape') onClose()
      if (!current) return
      if (event.key === 'Enter') {
        event.preventDefault()
        toggleStep(current.goal.id, current.step.id)
        setSkipped((previous) => {
          const next = new Set(previous)
          next.delete(current.step.id)
          return next
        })
      }
      if (event.key.toLowerCase() === 's') setSkipped((previous) => new Set(previous).add(current.step.id))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [current, onClose, toggleStep])

  const changeMinutes = (amount: number) => {
    const next = Math.min(120, Math.max(1, minutes + amount))
    setMinutes(next)
    setRemaining(next * 60)
    setFinished(false)
  }

  const toggleTimer = () => {
    if (endsAt !== null) {
      setRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
      setEndsAt(null)
    } else {
      if (remaining === 0) setRemaining(minutes * 60)
      setFinished(false)
      setEndsAt(Date.now() + Math.max(remaining, 1) * 1000)
    }
  }

  return (
    <motion.main className="focus-screen min-h-[100dvh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <header className="overlay-header">
        <span className="brand">MindMapper</span>
        <button className="quiet-button" onClick={onClose}>Exit <X size={16} /></button>
      </header>
      {current ? (
        <div className="focus-layout">
          <motion.section className="focus-task" key={current.step.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <p className="eyebrow">{current.goal.title}</p>
            <h1>{current.step.title}</h1>
            <p className="focus-meta">
              <span className="dot" style={{ background: QUADRANT_META[current.goal.quadrant].color }} />
              {QUADRANT_META[current.goal.quadrant].name}
              {current.step.dueDate && <><span aria-hidden="true">·</span>{dateLabel(current.step.dueDate)}</>}
            </p>
            <div className="focus-actions">
              <button className="primary-button" onClick={() => toggleStep(current.goal.id, current.step.id)}><Check size={17} /> Done <kbd>Enter</kbd></button>
              <button className="secondary-button" onClick={() => setSkipped((previous) => new Set(previous).add(current.step.id))}>Skip <kbd>S</kbd></button>
            </div>
          </motion.section>
          <section className="timer-panel" aria-label="Focus timer">
            <div className="timer-adjust">
              <button className="icon-button" aria-label="Decrease timer by one minute" onClick={() => changeMinutes(-1)} disabled={endsAt !== null}><Minus size={17} /></button>
              <span>{endsAt !== null ? 'TIME LEFT' : 'SET TIMER'}</span>
              <button className="icon-button" aria-label="Increase timer by one minute" onClick={() => changeMinutes(1)} disabled={endsAt !== null}><Plus size={17} /></button>
            </div>
            <button className={`timer-start${endsAt !== null ? ' running' : ''}`} onClick={toggleTimer} aria-label={endsAt !== null ? 'Pause focus timer' : 'Start focus timer'}>
              <span className="timer-number">{endsAt !== null ? formatTime(remaining) : `${minutes}`}</span>
              <span className="timer-caption">{endsAt !== null ? 'Pause' : finished ? 'Start again' : 'Start timer'}</span>
            </button>
            <div className="timer-presets">
              {[15, 25, 45].map((preset) => (
                <button key={preset} className={minutes === preset ? 'preset active' : 'preset'} onClick={() => { setMinutes(preset); setRemaining(preset * 60); setFinished(false) }} disabled={endsAt !== null}>
                  {preset} min
                </button>
              ))}
            </div>
            <button className="timer-reset" onClick={() => { setEndsAt(null); setRemaining(minutes * 60); setFinished(false) }}>Reset</button>
          </section>
        </div>
      ) : (
        <div className="focus-empty">
          <p>Nothing left. Take a breath.</p>
          <button className="secondary-button" onClick={onClose}>Close Focus</button>
        </div>
      )}
    </motion.main>
  )
}

function BreatheOverlay({ onClose }: { onClose: () => void }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const interval = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - start) / 1000)
      if (seconds >= 76) {
        setElapsed(76)
        onClose()
      } else setElapsed(seconds)
    }, 250)
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const phaseProgress = elapsed % 19
  const phase = phaseProgress < 4 ? 'Breathe in' : phaseProgress < 11 ? 'Hold' : 'Breathe out'
  const cycle = Math.min(4, Math.floor(elapsed / 19) + 1)

  return (
    <motion.main className="breathe-screen min-h-[100dvh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <header className="overlay-header">
        <span className="brand">Breathe</span>
        <button className="quiet-button" onClick={onClose}>End session <X size={16} /></button>
      </header>
      <div className="breathe-content">
        <div className="breath-circle" />
        <p className="breath-phase">{phase}</p>
        <p className="breath-count">Cycle {cycle} of 4</p>
      </div>
    </motion.main>
  )
}

export default function App() {
  const data = useAppStore((state) => state.data)
  const addGoal = useAppStore((state) => state.addGoal)
  const renameGoal = useAppStore((state) => state.renameGoal)
  const moveGoal = useAppStore((state) => state.moveGoal)
  const deleteGoal = useAppStore((state) => state.deleteGoal)
  const restoreGoal = useAppStore((state) => state.restoreGoal)
  const addStep = useAppStore((state) => state.addStep)
  const toggleStep = useAppStore((state) => state.toggleStep)
  const setDueDate = useAppStore((state) => state.setDueDate)
  const deleteStep = useAppStore((state) => state.deleteStep)
  const restoreStep = useAppStore((state) => state.restoreStep)
  const replaceData = useAppStore((state) => state.replaceData)

  const [openQuadrant, setOpenQuadrant] = useState<Quadrant | null>('do')
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null)
  const [addingGoalTo, setAddingGoalTo] = useState<Quadrant | null>(null)
  const [addingStepTo, setAddingStepTo] = useState<string | null>(null)
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [focusOpen, setFocusOpen] = useState(false)
  const [breatheOpen, setBreatheOpen] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const hadGoals = useRef(data.goals.length > 0)

  const selectedGoal = data.goals.find((goal) => goal.id === selectedGoalId) ?? null
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia('(min-width: 768px)').matches)
  const showToast = useCallback((next: ToastState) => setToast(next), [])
  const closeFocus = useCallback(() => setFocusOpen(false), [])
  const closeBreathe = useCallback(() => setBreatheOpen(false), [])

  useEffect(() => {
    const webApp = (window as TelegramWindow).Telegram?.WebApp
    webApp?.ready?.()
    webApp?.expand?.()
    webApp?.disableVerticalSwipes?.()
    webApp?.setHeaderColor?.('#0B0F14')
    webApp?.setBackgroundColor?.('#0B0F14')
  }, [])

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    const update = () => setIsDesktop(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timeout)
  }, [toast])

  useEffect(() => {
    const updateExistingGoals = (state: ReturnType<typeof useAppStore.getState>) => {
      hadGoals.current = state.data.goals.length > 0
    }
    if (useAppStore.persist.hasHydrated()) updateExistingGoals(useAppStore.getState())
    return useAppStore.persist.onFinishHydration(updateExistingGoals)
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [menuOpen])

  useEffect(() => {
    if (data.goals.length > 0 && !hadGoals.current) {
      hadGoals.current = true
      void navigator.storage?.persist?.().catch((error: unknown) => console.warn('Could not request persistent storage', error))
    }
  }, [data.goals.length])

  const commitDraft = (kind: 'goal' | 'step', target: string) => {
    const value = draft.trim()
    if (value) {
      if (kind === 'goal') {
        const goalId = addGoal(value, target as Quadrant)
        setSelectedGoalId(goalId)
        setOpenQuadrant(target as Quadrant)
      }
      else addStep(target, value)
    }
    setDraft('')
    setAddingGoalTo(null)
    setAddingStepTo(null)
  }

  const handleMoveGoal = (goal: Goal, quadrant: Quadrant) => {
    if (goal.quadrant === quadrant) return
    moveGoal(goal.id, quadrant)
    setOpenQuadrant(quadrant)
    setSelectedGoalId(goal.id)
    setEditingGoalId(null)
    setDraft('')
  }

  const undoableDeleteGoal = (goal: Goal) => {
    const index = data.goals.findIndex((item) => item.id === goal.id)
    deleteGoal(goal.id)
    showToast({ message: 'Goal deleted', undo: () => restoreGoal(goal, index) })
    if (selectedGoalId === goal.id) setSelectedGoalId(null)
  }

  const undoableDeleteStep = (goal: Goal, step: Step) => {
    const index = goal.steps.findIndex((item) => item.id === step.id)
    deleteStep(goal.id, step.id)
    showToast({ message: 'Step deleted', undo: () => restoreStep(goal.id, step, index) })
  }

  const exportData = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `mindmapper-${todayString()}.json`
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMenuOpen(false)
  }

  const importData = async (file?: File) => {
    if (!file) return
    const previous: AppData = data
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!isAppData(parsed)) throw new Error('The file is not a valid MindMapper data export.')
      replaceData(parsed)
      showToast({ message: 'Data imported', undo: () => replaceData(previous) })
    } catch (error) {
      showToast({ message: error instanceof Error ? `Import failed: ${error.message}` : 'Import failed. Check the JSON file.' })
    } finally {
      if (importRef.current) importRef.current.value = ''
      setMenuOpen(false)
    }
  }

  const renderStep = (goal: Goal, step: Step) => {
    const overdue = Boolean(step.dueDate && step.dueDate < todayString() && !step.done)
    return (
      <div className={`step-row${step.done ? ' is-done' : ''}`} key={step.id}>
        <button className={`step-check${step.done ? ' checked' : ''}`} aria-label={step.done ? 'Mark step incomplete' : 'Mark step done'} onClick={() => toggleStep(goal.id, step.id)}>
          {step.done && <Check size={12} strokeWidth={3} />}
        </button>
        <span className="step-title">{step.title}</span>
        <label className={`date-picker${overdue ? ' overdue' : ''}`} title="Set due date">
          <span>{step.dueDate ? dateLabel(step.dueDate) : 'Add date'}</span>
          <input type="date" aria-label={`Due date for ${step.title}`} value={step.dueDate ?? ''} onChange={(event) => setDueDate(goal.id, step.id, event.target.value || undefined)} />
        </label>
        <button className="delete-button step-delete" aria-label={`Delete ${step.title}`} onClick={() => undoableDeleteStep(goal, step)}><X size={15} /></button>
      </div>
    )
  }

  const finishRename = (goal: Goal) => {
    if (draft.trim()) renameGoal(goal.id, draft.trim())
    setEditingGoalId(null)
    setDraft('')
  }

  const renderGoalContent = (goal: Goal) => (
    <div className="goal-content">
      {!isDesktop && <div className="mobile-goal-heading">
        {editingGoalId === goal.id ? (
          <input autoFocus className="inline-input mobile-goal-title" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => finishRename(goal)} onKeyDown={(event) => {
            if (event.key === 'Enter') finishRename(goal)
            if (event.key === 'Escape') { setEditingGoalId(null); setDraft('') }
          }} />
        ) : <button className="mobile-goal-title" onClick={() => { setEditingGoalId(goal.id); setDraft(goal.title) }}>{goal.title}</button>}
        <div className="move-dots" aria-label="Move goal to shelf">
          {QUADRANTS.map((target) => <button key={target} title={`Move to ${QUADRANT_META[target].name}`} aria-label={`Move to ${QUADRANT_META[target].name}`} className={`move-dot${goal.quadrant === target ? ' selected' : ''}`} onClick={() => handleMoveGoal(goal, target)}><span className="move-dot-core" style={{ background: QUADRANT_META[target].color }} /></button>)}
        </div>
      </div>}
      {goal.steps.map((step) => renderStep(goal, step))}
      {addingStepTo === goal.id ? (
        <input
          autoFocus
          className="inline-input add-step-input"
          placeholder="+ Add a step"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commitDraft('step', goal.id)
            if (event.key === 'Escape') { setDraft(''); setAddingStepTo(null) }
          }}
          onBlur={() => { if (!draft.trim()) setAddingStepTo(null) }}
        />
      ) : <button className="text-add" onClick={() => { setDraft(''); setAddingStepTo(goal.id) }}>+ Add a step</button>}
    </div>
  )

  return (
    <main className="app-shell min-h-[100dvh]">
      <header className="topbar">
        <span className="brand">MindMapper</span>
        <div className="header-actions">
          <button className="header-button" onClick={() => setFocusOpen(true)}><Target size={16} /> Focus</button>
          <button className="header-button icon-label" aria-label="Breathe" onClick={() => setBreatheOpen(true)}><Wind size={16} /><span>Breathe</span></button>
          <div className="menu-anchor" ref={menuRef}>
            <button className="header-button icon-label" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><Ellipsis size={17} /><span>Menu</span></button>
            {menuOpen && <div className="menu-popover">
              <button onClick={exportData}>Export data</button>
              <button onClick={() => importRef.current?.click()}>Import data</button>
              <p>Stored locally on this device. Export JSON to back up or move devices.</p>
            </div>}
          </div>
          <input ref={importRef} className="visually-hidden" type="file" accept="application/json,.json" onChange={(event) => void importData(event.target.files?.[0])} />
        </div>
      </header>

      <div className="workspace">
        <aside className="shelf-list" aria-label="Priority shelves">
          {QUADRANTS.map((quadrant) => {
            const meta = QUADRANT_META[quadrant]
            const goals = data.goals.filter((goal) => goal.quadrant === quadrant)
            const isOpen = openQuadrant === quadrant
            return (
              <section className={`shelf${isOpen ? ' shelf-open' : ''}`} key={quadrant}>
                <button className="shelf-heading" onClick={() => setOpenQuadrant(isOpen ? null : quadrant)} aria-expanded={isOpen}>
                  <span className="dot" style={{ background: meta.color }} />
                  <span className="shelf-name">{meta.name}</span>
                  <span className="shelf-count">{goals.length}</span>
                  <ChevronRight className="shelf-chevron" size={16} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && <motion.div className="shelf-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
                    {goals.length === 0 && <p className="empty-copy">{EMPTY_COPY[quadrant]}</p>}
                    {goals.map((goal) => {
                      const done = goal.steps.filter((step) => step.done).length
                      const selected = selectedGoalId === goal.id
                      return (
                        <div className={`goal-wrap${selected ? ' goal-selected' : ''}`} key={goal.id}>
                          <div className="goal-row">
                            <button className="goal-select" onClick={() => {
                              if (!isDesktop && selected) { setEditingGoalId(goal.id); setDraft(goal.title) }
                              else { setSelectedGoalId(goal.id); setOpenQuadrant(quadrant); setEditingGoalId(null); setDraft('') }
                            }}>{goal.title}</button>
                            <span className="goal-progress-count">{done}/{goal.steps.length}</span>
                            <button className="delete-button goal-delete" aria-label={`Delete ${goal.title}`} onClick={() => undoableDeleteGoal(goal)}><X size={15} /></button>
                          </div>
                          <button className="progress-track" aria-label={`Rename ${goal.title}`} onClick={() => { setSelectedGoalId(goal.id); setOpenQuadrant(quadrant); setEditingGoalId(goal.id); setDraft(goal.title) }}>
                            <span style={{ width: `${goal.steps.length ? done / goal.steps.length * 100 : 0}%`, background: meta.color }} />
                          </button>
                          {selected && !isDesktop && renderGoalContent(goal)}
                        </div>
                      )
                    })}
                    {addingGoalTo === quadrant ? (
                      <input autoFocus className="inline-input add-goal-input" placeholder="+ Add a goal" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                        if (event.key === 'Enter') commitDraft('goal', quadrant)
                        if (event.key === 'Escape') { setDraft(''); setAddingGoalTo(null) }
                      }} onBlur={() => { if (!draft.trim()) setAddingGoalTo(null) }} />
                    ) : <button className="text-add add-goal" onClick={() => { setDraft(''); setAddingGoalTo(quadrant) }}>+ Add a goal</button>}
                  </motion.div>}
                </AnimatePresence>
              </section>
            )
          })}
        </aside>

        <section className="detail-pane">
          {isDesktop && selectedGoal ? (
            <>
              <div className="detail-heading">
                <div>
                  {isDesktop && editingGoalId === selectedGoal.id ? (
                    <input autoFocus className="inline-input detail-title-input" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={() => finishRename(selectedGoal)} onKeyDown={(event) => {
                      if (event.key === 'Enter') finishRename(selectedGoal)
                      if (event.key === 'Escape') { setEditingGoalId(null); setDraft('') }
                    }} />
                  ) : isDesktop ? <button className="detail-title" onClick={() => { setEditingGoalId(selectedGoal.id); setDraft(selectedGoal.title) }}>{selectedGoal.title}</button> : null}
                  <div className="detail-meta">
                    <span className="dot" style={{ background: QUADRANT_META[selectedGoal.quadrant].color }} />
                    {QUADRANT_META[selectedGoal.quadrant].name}
                    {selectedGoal.steps.length > 0 && <> · {selectedGoal.steps.filter((step) => step.done).length} of {selectedGoal.steps.length} done</>}
                  </div>
                </div>
                <div className="move-dots" aria-label="Move goal to shelf">
                  {QUADRANTS.map((quadrant) => <button key={quadrant} title={`Move to ${QUADRANT_META[quadrant].name}`} aria-label={`Move to ${QUADRANT_META[quadrant].name}`} className={`move-dot${selectedGoal.quadrant === quadrant ? ' selected' : ''}`} onClick={() => handleMoveGoal(selectedGoal, quadrant)}><span className="move-dot-core" style={{ background: QUADRANT_META[quadrant].color }} /></button>)}
                </div>
              </div>
              <div className="detail-progress"><span style={{ width: `${selectedGoal.steps.length ? selectedGoal.steps.filter((step) => step.done).length / selectedGoal.steps.length * 100 : 0}%`, background: QUADRANT_META[selectedGoal.quadrant].color }} /></div>
              {selectedGoal.steps.map((step) => renderStep(selectedGoal, step))}
              {addingStepTo === selectedGoal.id ? (
                <input autoFocus className="inline-input add-step-input" placeholder="+ Add a step" value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
                  if (event.key === 'Enter') commitDraft('step', selectedGoal.id)
                  if (event.key === 'Escape') { setDraft(''); setAddingStepTo(null) }
                }} onBlur={() => { if (!draft.trim()) setAddingStepTo(null) }} />
              ) : <button className="text-add" onClick={() => { setDraft(''); setAddingStepTo(selectedGoal.id) }}>+ Add a step</button>}
            </>
          ) : isDesktop ? <p className="select-prompt">Choose a goal to see its steps.</p> : null}
        </section>
      </div>

      <AnimatePresence>
        {focusOpen && <FocusOverlay key="focus" goals={data.goals} onClose={closeFocus} onToast={showToast} />}
        {breatheOpen && <BreatheOverlay key="breathe" onClose={closeBreathe} />}
      </AnimatePresence>
      <AnimatePresence>
        {toast && <motion.div className="toast" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
          <span>{toast.message}</span>
          {toast.undo && <button onClick={() => { toast.undo?.(); setToast(null) }}>Undo</button>}
        </motion.div>}
      </AnimatePresence>
    </main>
  )
}
