import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

export function useDrafts(limit = 20) {
  const [drafts, setDrafts] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from('content_drafts')
      .select('id, skill_id, stage, content, metadata, created_at')
      .order('created_at', { ascending: false })
      .limit(limit)
    setDrafts(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function deleteDraft(id) {
    await supabase.from('content_drafts').delete().eq('id', id)
    setDrafts(prev => prev.filter(d => d.id !== id))
  }

  return { drafts, loading, reload: load, deleteDraft }
}

export function useGenerationStats() {
  const [stats, setStats] = useState({ totalPosts: 0, totalTokens: 0, cacheHitRate: 0 })

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('generation_history')
        .select('input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens')

      if (!data || data.length === 0) return

      const totalInput = data.reduce((s, r) => s + (r.input_tokens ?? 0), 0)
      const totalCacheRead = data.reduce((s, r) => s + (r.cache_read_tokens ?? 0), 0)
      const totalTokens = totalInput + data.reduce((s, r) => s + (r.output_tokens ?? 0), 0)
      const cacheHitRate = totalInput > 0 ? Math.round((totalCacheRead / totalInput) * 100) : 0

      setStats({ totalPosts: data.length, totalTokens, cacheHitRate })
    }
    load()
  }, [])

  return stats
}
