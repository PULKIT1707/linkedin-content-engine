import { useState } from 'react'
import { getAllSkills } from '../skills/registry'
import { useGeneration } from '../hooks/useGeneration'
import { supabase } from '../lib/supabase'
import Button from '../components/common/Button'
import Card from '../components/common/Card'

const PIPELINE_STAGES = ['Fetching brief', 'Drafting', 'Scoring', 'Revising', 'Finalizing']

export default function ContentCreator() {
  const skills = getAllSkills()
  const [selectedSkill, setSelectedSkill] = useState(skills[0]?.id ?? '')
  const [topic, setTopic] = useState('')
  const [briefUrl, setBriefUrl] = useState('')
  const [gdriveUrl, setGdriveUrl] = useState('')
  const [scheduleDate, setScheduleDate] = useState('')
  const [publishing, setPublishing] = useState(false)
  const [publishStatus, setPublishStatus] = useState('')

  const { generate, loading, stage, result, error } = useGeneration()

  async function handleGenerate(e) {
    e.preventDefault()
    await generate({ skillId: selectedSkill, topic, briefUrl, gdriveUrl })
  }

  async function handlePublishNow() {
    if (!result?.draft_id) return
    setPublishing(true)
    setPublishStatus('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/post-to-linkedin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ user_id: user.id, content: result.content, draft_id: result.draft_id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setPublishStatus(`Posted! LinkedIn ID: ${data.linkedin_post_id}`)
    } catch (err) {
      setPublishStatus(`Failed: ${err.message}`)
    } finally {
      setPublishing(false)
    }
  }

  async function handleSchedule() {
    if (!result?.draft_id || !scheduleDate) return
    const { data: { user } } = await supabase.auth.getUser()
    await supabase.from('scheduled_posts').insert({
      draft_id: result.draft_id,
      user_id: user.id,
      scheduled_at: new Date(scheduleDate).toISOString(),
    })
    setPublishStatus('Scheduled successfully.')
  }

  const stageIndex = PIPELINE_STAGES.indexOf(stage)

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold">Create Content</h1>

      {/* Skill picker */}
      <Card>
        <p className="text-sm font-medium text-gray-700 mb-3">Content type</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {skills.map(skill => (
            <button
              key={skill.id}
              onClick={() => setSelectedSkill(skill.id)}
              className={`p-3 rounded-lg border text-left text-sm transition-colors ${
                selectedSkill === skill.id
                  ? 'border-linkedin bg-blue-50 text-linkedin font-medium'
                  : 'border-gray-200 text-gray-600 hover:border-gray-300'
              }`}
            >
              <div className="font-medium">{skill.name}</div>
              <div className="text-xs text-gray-400 mt-0.5 line-clamp-2">{skill.description}</div>
            </button>
          ))}
        </div>
      </Card>

      {/* Input form */}
      <Card>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Topic or prompt</label>
            <textarea
              value={topic}
              onChange={e => setTopic(e.target.value)}
              rows={3}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin resize-none"
              placeholder="e.g. Why async hiring is killing candidate experience in 2025"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Notion brief URL <span className="text-gray-400">(optional)</span></label>
              <input
                type="url"
                value={briefUrl}
                onChange={e => setBriefUrl(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin"
                placeholder="https://notion.so/..."
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Google Doc URL <span className="text-gray-400">(optional)</span></label>
              <input
                type="url"
                value={gdriveUrl}
                onChange={e => setGdriveUrl(e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-linkedin"
                placeholder="https://docs.google.com/..."
              />
            </div>
          </div>
          <Button type="submit" disabled={loading || (!topic && !briefUrl && !gdriveUrl)}>
            {loading ? 'Generating…' : 'Generate'}
          </Button>
        </form>
      </Card>

      {/* Pipeline progress */}
      {loading && (
        <Card>
          <p className="text-sm font-medium text-gray-700 mb-3">Pipeline</p>
          <div className="flex items-center gap-2">
            {PIPELINE_STAGES.map((s, i) => (
              <div key={s} className="flex items-center gap-2">
                <div className={`flex items-center gap-1.5 text-xs px-2 py-1 rounded-full ${
                  i < stageIndex ? 'bg-green-100 text-green-700' :
                  i === stageIndex ? 'bg-blue-100 text-linkedin animate-pulse' :
                  'bg-gray-100 text-gray-400'
                }`}>
                  {i < stageIndex ? '✓ ' : ''}{s}
                </div>
                {i < PIPELINE_STAGES.length - 1 && <span className="text-gray-300">›</span>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>
      )}

      {/* Result */}
      {result && (
        <Card>
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-medium text-gray-700">Finalized draft</p>
            {result.score && (
              <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                result.score >= 8 ? 'bg-green-100 text-green-700' :
                result.score >= 6 ? 'bg-yellow-100 text-yellow-700' :
                'bg-red-100 text-red-600'
              }`}>Score {result.score}/10</span>
            )}
          </div>

          <div className="bg-gray-50 rounded-lg p-4 text-sm whitespace-pre-wrap text-gray-800 leading-relaxed mb-4">
            {result.content}
          </div>

          <div className="text-xs text-gray-400 mb-4">
            Tokens: {result.usage?.input_tokens ?? '—'} in · {result.usage?.output_tokens ?? '—'} out
            {result.usage?.cache_read_input_tokens > 0 && ` · ${result.usage.cache_read_input_tokens} from cache`}
          </div>

          {publishStatus && (
            <div className={`text-sm mb-4 px-3 py-2 rounded-lg ${publishStatus.startsWith('Failed') ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-700'}`}>
              {publishStatus}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handlePublishNow} disabled={publishing}>
              {publishing ? 'Posting…' : 'Post to LinkedIn now'}
            </Button>
            <div className="flex items-center gap-2">
              <input
                type="datetime-local"
                value={scheduleDate}
                onChange={e => setScheduleDate(e.target.value)}
                className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-linkedin"
              />
              <Button variant="secondary" onClick={handleSchedule} disabled={!scheduleDate}>Schedule</Button>
            </div>
            <button
              onClick={() => navigator.clipboard.writeText(result.content)}
              className="text-sm text-gray-400 hover:text-gray-600 transition-colors"
            >
              Copy
            </button>
          </div>
        </Card>
      )}
    </div>
  )
}
