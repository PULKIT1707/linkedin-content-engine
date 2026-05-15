import OpenAI from 'npm:openai'
import { createClient } from 'npm:@supabase/supabase-js'

const openai = new OpenAI({ apiKey: Deno.env.get('OPENAI_API_KEY') })
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function searchTrending(query: string): Promise<string> {
  try {
    const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/web-search`
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
      },
      body: JSON.stringify({ query }),
    })
    if (!res.ok) return ''
    const data = await res.json()
    return (data.results ?? [])
      .map((r: { title: string; source?: string }) => `[${r.source ?? 'news'}] ${r.title}`)
      .join('\n')
  } catch {
    return ''
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })

  try {
    const { user_id } = await req.json()
    if (!user_id) throw new Error('Missing user_id')

    const { data: profile } = await supabase
      .from('profiles')
      .select('content_pillars, linkedin_headline, industry')
      .eq('id', user_id)
      .single()

    const pillars = (profile?.content_pillars as Array<{ name: string; description: string; keywords: string }>) ?? []
    if (pillars.length === 0) {
      return new Response(JSON.stringify({ suggestions: [], message: 'No content pillars defined. Add pillars in Settings.' }), {
        headers: { 'Content-Type': 'application/json', ...CORS },
      })
    }

    // Count posts per pillar this week
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const { data: recentDrafts } = await supabase
      .from('content_drafts')
      .select('pillar')
      .eq('user_id', user_id)
      .gte('created_at', weekAgo)

    const pillarCounts: Record<string, number> = {}
    pillars.forEach(p => { pillarCounts[p.name] = 0 })
    recentDrafts?.forEach(d => { if (d.pillar && pillarCounts[d.pillar] !== undefined) pillarCounts[d.pillar]++ })

    const overduePillar = pillars.reduce((min, p) =>
      (pillarCounts[p.name] ?? 0) < (pillarCounts[min.name] ?? 0) ? p : min
    , pillars[0])

    // Use multi-source web search (Google News + HackerNews + Reddit)
    const searchQuery = `${overduePillar.keywords || overduePillar.name}`
    const headlines = await searchTrending(searchQuery)

    const userContext = [
      profile?.linkedin_headline ? `User's LinkedIn headline: ${profile.linkedin_headline}` : '',
      profile?.industry ? `Industry: ${profile.industry}` : '',
    ].filter(Boolean).join('\n')

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 400,
      temperature: 0.8,
      messages: [
        {
          role: 'system',
          content: `You suggest specific LinkedIn post topics based on trending news from Google News, HackerNews, and Reddit. Return exactly 3 topic suggestions as a JSON array.
Each suggestion: {"topic": "specific angle to write about", "hook": "one-sentence opening line for the post", "why": "why this is timely"}.
Topics must be specific and opinionated — not "AI in hiring" but "Why LinkedIn's new AI screening tool will backfire on recruiters".
Prefer topics from HackerNews and Reddit sources as they reflect what tech professionals are actively discussing.
${userContext}`,
        },
        {
          role: 'user',
          content: `Content pillar: ${overduePillar.name}\nDescription: ${overduePillar.description || ''}\n\nTrending now (Google News, HackerNews, Reddit):\n${headlines || 'No fresh headlines found — suggest evergreen angles for this pillar.'}\n\nSuggest 3 specific LinkedIn post topics for this pillar.`,
        },
      ],
    })

    const raw = response.choices[0].message.content?.trim() ?? '[]'
    const jsonMatch = raw.match(/\[[\s\S]*\]/)
    const suggestions = jsonMatch ? JSON.parse(jsonMatch[0]) : []

    return new Response(
      JSON.stringify({ pillar: overduePillar.name, pillar_counts: pillarCounts, suggestions }),
      { headers: { 'Content-Type': 'application/json', ...CORS } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS },
    })
  }
})
