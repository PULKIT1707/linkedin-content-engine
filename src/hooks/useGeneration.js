import { useState } from 'react'
import { supabase } from '../lib/supabase'

const STAGES = ['Fetching brief', 'Drafting', 'Scoring', 'Revising', 'Finalizing']

export function useGeneration() {
  const [loading, setLoading] = useState(false)
  const [stage, setStage] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  async function generate({ skillId, topic, briefUrl, gdriveUrl }) {
    setLoading(true)
    setResult(null)
    setError('')

    // Simulate pipeline stage updates while waiting for the Edge Function
    let stageIdx = 0
    setStage(STAGES[0])
    const ticker = setInterval(() => {
      stageIdx = Math.min(stageIdx + 1, STAGES.length - 1)
      setStage(STAGES[stageIdx])
    }, 4000)

    try {
      const { data: { user } } = await supabase.auth.getUser()
      const { data: { session } } = await supabase.auth.getSession()

      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            skill_id: skillId,
            topic,
            brief_url: briefUrl,
            gdrive_url: gdriveUrl,
            user_id: user.id,
          }),
        }
      )

      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Generation failed')
      setResult(data)
    } catch (err) {
      setError(err.message)
    } finally {
      clearInterval(ticker)
      setStage('')
      setLoading(false)
    }
  }

  return { generate, loading, stage, result, error }
}
