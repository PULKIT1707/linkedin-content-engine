const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface Result {
  title: string
  url: string
  snippet: string
  age: string
  source: 'google' | 'hackernews' | 'reddit'
}

// ─── Google News RSS ──────────────────────────────────────────────────────────
async function fetchGoogleNews(query: string): Promise<Result[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)' } })
    if (!res.ok) return []
    const xml = await res.text()
    const items: Result[] = []
    const itemRegex = /<item>([\s\S]*?)<\/item>/g
    let match
    while ((match = itemRegex.exec(xml)) !== null && items.length < 5) {
      const block = match[1]
      const title = (/<title><!\[CDATA\[(.*?)\]\]><\/title>/.exec(block) ?? /<title>(.*?)<\/title>/.exec(block))?.[1] ?? ''
      const url2 = (/<link>(.*?)<\/link>/.exec(block) ?? /<guid[^>]*>(.*?)<\/guid>/.exec(block))?.[1] ?? ''
      const snippet = (/<description><!\[CDATA\[(.*?)\]\]><\/description>/.exec(block) ?? /<description>(.*?)<\/description>/.exec(block))?.[1]
        ?.replace(/<[^>]+>/g, '').trim() ?? ''
      const pubDate = (/<pubDate>(.*?)<\/pubDate>/.exec(block))?.[1] ?? ''
      if (title) items.push({ title, url: url2, snippet: snippet.slice(0, 250), age: pubDate, source: 'google' })
    }
    return items
  } catch {
    return []
  }
}

// ─── HackerNews (top tech stories — no keyword filter, already curated by community) ─
async function fetchHackerNews(_query: string): Promise<Result[]> {
  try {
    const idsRes = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json')
    if (!idsRes.ok) return []
    const ids: number[] = await idsRes.json()

    const items = await Promise.all(
      ids.slice(0, 20).map(id =>
        fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)
          .then(r => r.ok ? r.json() : null)
          .catch(() => null)
      )
    )

    return items
      .filter((item): item is { title: string; url?: string; score: number; time: number; id: number } =>
        item && item.title && item.score > 10
      )
      .slice(0, 4)
      .map(item => ({
        title: item.title,
        url: item.url ?? `https://news.ycombinator.com/item?id=${item.id}`,
        snippet: `Score: ${item.score}`,
        age: new Date(item.time * 1000).toUTCString(),
        source: 'hackernews' as const,
      }))
  } catch {
    return []
  }
}

// ─── Reddit (r/artificial + r/MachineLearning via RSS — bypasses IP blocks) ──
async function fetchReddit(_query: string): Promise<Result[]> {
  try {
    const subreddits = ['artificial', 'MachineLearning']

    const xmlFeeds = await Promise.all(
      subreddits.map(sub =>
        fetch(`https://www.reddit.com/r/${sub}/hot.rss`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)' },
        })
          .then(r => r.ok ? r.text() : null)
          .catch(() => null)
      )
    )

    const posts: Result[] = []
    for (const xml of xmlFeeds) {
      if (!xml) continue
      const entryRegex = /<entry>([\s\S]*?)<\/entry>/g
      let match
      while ((match = entryRegex.exec(xml)) !== null && posts.length < 4) {
        const block = match[1]
        const title = (/<title[^>]*><!\[CDATA\[(.*?)\]\]><\/title>/.exec(block) ?? /<title[^>]*>(.*?)<\/title>/.exec(block))?.[1]?.trim() ?? ''
        const url = /<link[^>]*href="([^"]+)"/.exec(block)?.[1] ?? ''
        const updated = /<updated>(.*?)<\/updated>/.exec(block)?.[1] ?? ''
        if (title && !title.includes('stickied')) {
          posts.push({ title, url, snippet: '', age: updated, source: 'reddit' as const })
        }
      }
    }
    return posts.slice(0, 4)
  } catch {
    return []
  }
}

// ─── Main handler ─────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })

  try {
    const { query } = await req.json()
    if (!query) throw new Error('Missing query')

    // Fetch all three sources in parallel
    const [googleResults, hnResults, redditResults] = await Promise.all([
      fetchGoogleNews(query),
      fetchHackerNews(query),
      fetchReddit(query),
    ])

    // Interleave: google first (most news-dense), then hn/reddit for professional signal
    const combined: Result[] = []
    const maxLen = Math.max(googleResults.length, hnResults.length, redditResults.length)
    for (let i = 0; i < maxLen && combined.length < 8; i++) {
      if (i < googleResults.length) combined.push(googleResults[i])
      if (i < hnResults.length && combined.length < 8) combined.push(hnResults[i])
      if (i < redditResults.length && combined.length < 8) combined.push(redditResults[i])
    }

    if (combined.length === 0) throw new Error('No results found from any source')

    return new Response(JSON.stringify({ results: combined }), {
      headers: { 'Content-Type': 'application/json', ...CORS },
    })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS },
    })
  }
})
