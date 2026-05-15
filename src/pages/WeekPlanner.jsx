import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { getAllSkills } from '../skills/registry'
import Card from '../components/common/Card'
import Button from '../components/common/Button'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']

const DEFAULT_SKILLS = [
  'trending-ai',
  'thought-leadership',
  'industry-insight',
  'personal-story',
  'job-post',
]

function nextMonday() {
  const d = new Date()
  const day = d.getDay()
  const diff = day === 0 ? 1 : 8 - day
  d.setDate(d.getDate() + diff)
  d.setHours(9, 0, 0, 0)
  return d
}

function slotDate(startDate, dayIndex) {
  const d = new Date(startDate)
  d.setDate(d.getDate() + dayIndex)
  return d
}

function formatDate(d) {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

function formatDateTime(d) {
  return d.toISOString().slice(0, 16)
}

export default function WeekPlanner() {
  const skills = getAllSkills()
  const [pillars, setPillars] = useState([])
  const [startDate, setStartDate] = useState(() => nextMonday())
  const [slots, setSlots] = useState(() =>
    DAYS.map((day, i) => ({
      day,
      skillId: DEFAULT_SKILLS[i] ?? skills[0]?.id ?? '',
      pillar: '',
      topic: '',
      status: 'idle',
      result: null,
      error: '',
    }))
  )
  const [scheduling, setScheduling] = useState(false)
  const [scheduleStatus, setScheduleStatus] = useState('')

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      supabase.from('profiles').select('content_pillars').eq('id', user.id).single()
        .then(({ data }) => {
          const p = data?.content_pillars ?? []
          setPillars(p)
          if (p.length > 0) {
            setSlots(prev => prev.map((slot, i) => ({
              ...slot,
              pillar: p[i % p.length]?.name ?? '',
            })))
          }
        })
    })
  }, [])

  function updateSlot(index, patch) {
    setSlots(prev => prev.map((s, i) => i === index ? { ...s, ...patch } : s))
  }

  async function generateSlot(index) {
    const slot = slots[index]
    const { data: { user } } = await supabase.auth.getUser()
    const { data: { session } } = await supabase.auth.getSession()

    updateSlot(index, { status: 'loading', result: null, error: '' })
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          skill_id: slot.skillId,
          topic: slot.topic || null,
          user_id: user.id,
          pillar: slot.pillar || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Generation failed')
      updateSlot(index, { status: 'done', result: data })
    } catch (err) {
      updateSlot(index, { status: 'error', error: err.message })
    }
  }

  async function generateAll() {
    await Promise.all(slots.map((_, i) => generateSlot(i)))
  }

  async function scheduleAll() {
    const doneSlots = slots.filter(s => s.status === 'done' && s.result?.draft_id)
    if (doneSlots.length === 0) return
    setScheduling(true)
    setScheduleStatus('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const rows = doneSlots.map((slot, i) => {
        const dayIndex = slots.indexOf(slot)
        const scheduledAt = slotDate(startDate, dayIndex)
        return {
          draft_id: slot.result.draft_id,
          user_id: user.id,
          scheduled_at: scheduledAt.toISOString(),
        }
      })
      const { error } = await supabase.from('scheduled_posts').insert(rows)
      if (error) throw error
      setScheduleStatus(`${rows.length} post${rows.length !== 1 ? 's' : ''} scheduled for the week.`)
    } catch (err) {
      setScheduleStatus(`Failed: ${err.message}`)
    } finally {
      setScheduling(false)
    }
  }

  const generatingCount = slots.filter(s => s.status === 'loading').length
  const doneCount = slots.filter(s => s.status === 'done').length
  const anyLoading = generatingCount > 0

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Week Planner</h1>
          <p className="text-sm text-gray-500 mt-0.5">Generate a full week of LinkedIn posts in one shot.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs text-gray-500">Week starting</label>
            <input
              type="date"
              value={formatDateTime(startDate).slice(0, 10)}
              onChange={e => {
                const d = new Date(e.target.value + 'T09:00:00')
                setStartDate(d)
              }}
              className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-linkedin"
            />
          </div>
          <Button onClick={generateAll} disabled={anyLoading}>
            {anyLoading ? `Generating… (${generatingCount} left)` : 'Generate all 5'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        {slots.map((slot, i) => {
          const date = slotDate(startDate, i)
          return (
            <div key={slot.day} className="flex flex-col gap-2">
              {/* Day header */}
              <div className="text-center">
                <p className="text-xs font-semibold text-gray-700">{slot.day}</p>
                <p className="text-xs text-gray-400">{formatDate(date)}</p>
              </div>

              <Card className="flex flex-col gap-2 min-h-64">
                {/* Skill selector */}
                <select
                  value={slot.skillId}
                  onChange={e => updateSlot(i, { skillId: e.target.value })}
                  className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-linkedin bg-white"
                  disabled={slot.status === 'loading'}
                >
                  {skills.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>

                {/* Pillar selector */}
                {pillars.length > 0 && (
                  <select
                    value={slot.pillar}
                    onChange={e => updateSlot(i, { pillar: e.target.value })}
                    className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-linkedin bg-white"
                    disabled={slot.status === 'loading'}
                  >
                    <option value="">No pillar</option>
                    {pillars.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
                  </select>
                )}

                {/* Optional topic hint */}
                <input
                  value={slot.topic}
                  onChange={e => updateSlot(i, { topic: e.target.value })}
                  placeholder="Topic hint (optional)"
                  className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-linkedin"
                  disabled={slot.status === 'loading'}
                />

                {/* Status / result */}
                <div className="flex-1 flex flex-col justify-between">
                  {slot.status === 'idle' && (
                    <div className="flex-1 flex items-center justify-center">
                      <p className="text-xs text-gray-300 text-center">Not generated</p>
                    </div>
                  )}

                  {slot.status === 'loading' && (
                    <div className="flex-1 flex items-center justify-center">
                      <p className="text-xs text-linkedin animate-pulse text-center">Generating…</p>
                    </div>
                  )}

                  {slot.status === 'error' && (
                    <div className="flex-1">
                      <p className="text-xs text-red-500 leading-snug">{slot.error}</p>
                    </div>
                  )}

                  {slot.status === 'done' && slot.result && (
                    <div className="flex-1 flex flex-col gap-1.5">
                      {slot.result.score && (
                        <span className={`self-start text-xs font-medium px-1.5 py-0.5 rounded-full ${
                          slot.result.score >= 8 ? 'bg-green-100 text-green-700' :
                          slot.result.score >= 6 ? 'bg-yellow-100 text-yellow-700' :
                          'bg-red-100 text-red-600'
                        }`}>
                          {slot.result.score}/10
                        </span>
                      )}
                      <p className="text-xs text-gray-600 leading-relaxed line-clamp-6 flex-1">
                        {slot.result.content}
                      </p>
                      <button
                        onClick={() => navigator.clipboard.writeText(slot.result.content)}
                        className="text-xs text-gray-400 hover:text-gray-600 text-left"
                      >
                        Copy
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => generateSlot(i)}
                    disabled={slot.status === 'loading'}
                    className="mt-2 text-xs text-linkedin hover:underline disabled:opacity-40 text-left"
                  >
                    {slot.status === 'done' ? '↻ Regenerate' : 'Generate'}
                  </button>
                </div>
              </Card>
            </div>
          )
        })}
      </div>

      {/* Schedule all footer */}
      {doneCount > 0 && (
        <Card>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-700">
                {doneCount} of 5 posts ready
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                Posts will be scheduled Mon–Fri at 9:00 AM starting {formatDate(startDate)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              {scheduleStatus && (
                <span className={`text-sm ${scheduleStatus.startsWith('Failed') ? 'text-red-600' : 'text-green-600'}`}>
                  {scheduleStatus}
                </span>
              )}
              <Button onClick={scheduleAll} disabled={scheduling || doneCount === 0}>
                {scheduling ? 'Scheduling…' : `Schedule ${doneCount} post${doneCount !== 1 ? 's' : ''}`}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
