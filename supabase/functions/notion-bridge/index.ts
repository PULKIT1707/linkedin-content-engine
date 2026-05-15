import { createClient } from 'npm:@supabase/supabase-js'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

async function getNotionToken(userId: string): Promise<string> {
  const { data } = await supabase
    .from('oauth_tokens')
    .select('access_token')
    .eq('user_id', userId)
    .eq('service', 'notion')
    .single()
  if (!data) throw new Error('Notion not connected. Go to Settings to connect.')
  return data.access_token
}

async function readPage(pageId: string, token: string): Promise<string> {
  // Normalize URL to page ID
  const id = pageId.replace(/.*\//, '').replace(/-/g, '').slice(0, 32)
  const res = await fetch(`https://api.notion.com/v1/blocks/${id}/children`, {
    headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28' },
  })
  if (!res.ok) throw new Error(`Notion API error: ${res.status}`)
  const { results } = await res.json()
  const text = results
    .filter((b: any) => b.type === 'paragraph' || b.type === 'heading_1' || b.type === 'heading_2' || b.type === 'bulleted_list_item')
    .map((b: any) => b[b.type]?.rich_text?.map((t: any) => t.plain_text).join('') ?? '')
    .join('\n')
  return text || 'No text content found in this Notion page.'
}

async function createCalendarEntry(userId: string, content: string, title: string, token: string): Promise<string> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('notion_database_id')
    .eq('id', userId)
    .single()

  if (!profile?.notion_database_id) return 'Notion database ID not set in profile settings.'

  const res = await fetch('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      parent: { database_id: profile.notion_database_id },
      properties: {
        Name: { title: [{ text: { content: title } }] },
        Status: { select: { name: 'Draft' } },
        Date: { date: { start: new Date().toISOString().split('T')[0] } },
      },
      children: [{
        object: 'block',
        type: 'paragraph',
        paragraph: { rich_text: [{ text: { content } }] },
      }],
    }),
  })
  if (!res.ok) return `Failed to create Notion page: ${res.status}`
  const page = await res.json()
  return `Created Notion calendar entry: ${page.url}`
}

Deno.serve(async (req) => {
  try {
    const { action, page_id, user_id, content, title } = await req.json()
    const token = await getNotionToken(user_id)

    if (action === 'read_page') {
      return new Response(await readPage(page_id, token), { headers: { 'Content-Type': 'text/plain' } })
    }
    if (action === 'create_calendar_entry') {
      return new Response(await createCalendarEntry(user_id, content, title, token), { headers: { 'Content-Type': 'text/plain' } })
    }
    return new Response('Unknown action', { status: 400 })
  } catch (err) {
    return new Response((err as Error).message, { status: 500 })
  }
})
