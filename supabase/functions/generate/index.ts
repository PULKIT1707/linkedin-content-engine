import OpenAI from 'npm:openai'
import { createClient } from 'npm:@supabase/supabase-js'

const openai = new OpenAI({ apiKey: Deno.env.get('OPENAI_API_KEY') })
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

// ─── Tool definitions Claude can call ────────────────────────────────────────
const TOOLS: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'fetch_notion_brief',
      description: 'Fetch a content brief or topic from a Notion page by its URL or page ID.',
      parameters: {
        type: 'object',
        properties: {
          page_id: { type: 'string', description: 'Notion page ID or URL' },
        },
        required: ['page_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_gdrive_doc',
      description: 'Fetch source material from a Google Doc by its URL or document ID.',
      parameters: {
        type: 'object',
        properties: {
          doc_id: { type: 'string', description: 'Google Doc ID or URL' },
        },
        required: ['doc_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the web for recent news, statistics, or trends on a topic.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'save_draft_to_notion',
      description: "Save the finalized LinkedIn post to the user's Notion content calendar.",
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: 'The finalized post content' },
          title: { type: 'string', description: 'Title for the Notion page entry' },
        },
        required: ['content', 'title'],
      },
    },
  },
]

// ─── Tool execution router ────────────────────────────────────────────────────
async function executeTool(
  toolName: string,
  args: Record<string, string>,
  userId: string
): Promise<string> {
  switch (toolName) {
    case 'fetch_notion_brief':
      return callBridge('notion-bridge', { action: 'read_page', page_id: args.page_id, user_id: userId })
    case 'fetch_gdrive_doc':
      return callBridge('gdrive-bridge', { action: 'read_doc', doc_id: args.doc_id, user_id: userId })
    case 'web_search':
      return callBridge('web-search', { query: args.query })
    case 'save_draft_to_notion':
      return callBridge('notion-bridge', {
        action: 'create_calendar_entry',
        content: args.content,
        title: args.title,
        user_id: userId,
      })
    default:
      return `Unknown tool: ${toolName}`
  }
}

async function callBridge(fnName: string, body: Record<string, string>): Promise<string> {
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/${fnName}`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) return `Error calling ${fnName}: ${res.status} ${await res.text()}`
  const data = await res.json()
  return typeof data === 'string' ? data : JSON.stringify(data)
}

// ─── Main handler ─────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    })
  }

  try {
    const { skill_id, brief_url, gdrive_url, topic, user_id, draft_id: existingDraftId } = await req.json()

    // Load profile for user context
    const { data: profile } = await supabase
      .from('profiles')
      .select('linkedin_headline, industry, voice_notes')
      .eq('id', user_id)
      .single()

    // Load skill config
    const { data: skill } = await supabase
      .from('skill_configs')
      .select('*')
      .eq('skill_id', skill_id)
      .single()

    if (!skill) throw new Error(`Skill not found: ${skill_id}`)

    const userContext = [
      profile?.linkedin_headline ? `LinkedIn headline: ${profile.linkedin_headline}` : '',
      profile?.industry ? `Industry: ${profile.industry}` : '',
      profile?.voice_notes ? `Voice/tone notes: ${profile.voice_notes}` : '',
    ].filter(Boolean).join('\n')

    const userInput = [
      topic ? `Topic: ${topic}` : '',
      brief_url ? `Notion brief URL: ${brief_url}` : '',
      gdrive_url ? `Google Doc URL: ${gdrive_url}` : '',
      'Please: 1) fetch any provided source material, 2) draft the post, 3) score it 1-10 with brief feedback, 4) revise based on the score, 5) output the final polished post. End with JSON on the last line: {"score": N, "final": "...post text..."}',
    ].filter(Boolean).join('\n')

    // ── Agentic tool use loop ───────────────────────────────────────────────
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      {
        role: 'system',
        content: `${skill.system_prompt}\n\n${userContext || 'No user profile provided.'}`,
      },
      { role: 'user', content: userInput },
    ]

    const toolCallLog: Array<{ tool: string; args: Record<string, string>; result: string }> = []
    let totalUsage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
    let finalText = ''

    let response = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: skill.max_tokens ?? 1500,
      temperature: skill.temperature ?? 0.7,
      tools: TOOLS,
      tool_choice: 'auto',
      messages,
    })

    if (response.usage) {
      totalUsage.prompt_tokens += response.usage.prompt_tokens
      totalUsage.completion_tokens += response.usage.completion_tokens
      totalUsage.total_tokens += response.usage.total_tokens
    }

    // Tool use loop
    while (response.choices[0].finish_reason === 'tool_calls') {
      const assistantMsg = response.choices[0].message
      messages.push(assistantMsg)

      const toolResults: OpenAI.Chat.ChatCompletionToolMessageParam[] = []
      for (const tc of assistantMsg.tool_calls ?? []) {
        const args = JSON.parse(tc.function.arguments) as Record<string, string>
        const result = await executeTool(tc.function.name, args, user_id)
        toolCallLog.push({ tool: tc.function.name, args, result })
        toolResults.push({ role: 'tool', tool_call_id: tc.id, content: result })
      }

      messages.push(...toolResults)

      response = await openai.chat.completions.create({
        model: 'gpt-4o',
        max_tokens: skill.max_tokens ?? 1500,
        temperature: skill.temperature ?? 0.7,
        tools: TOOLS,
        tool_choice: 'auto',
        messages,
      })

      if (response.usage) {
        totalUsage.prompt_tokens += response.usage.prompt_tokens
        totalUsage.completion_tokens += response.usage.completion_tokens
        totalUsage.total_tokens += response.usage.total_tokens
      }
    }

    finalText = response.choices[0].message.content ?? ''

    // Parse score + final content from JSON tail
    let score: number | null = null
    let finalContent = finalText
    const jsonMatch = finalText.match(/\{"score"\s*:\s*(\d+)[^}]*"final"\s*:\s*"([\s\S]*?)"\s*\}/)
    if (jsonMatch) {
      score = parseInt(jsonMatch[1])
      finalContent = jsonMatch[2].replace(/\\n/g, '\n')
    }

    // ── Persist to Supabase ─────────────────────────────────────────────────
    let draftId = existingDraftId
    if (!draftId) {
      const { data: draft, error } = await supabase
        .from('content_drafts')
        .insert({
          user_id,
          skill_id,
          stage: 'finalized',
          content: finalContent,
          metadata: { score, tool_calls: toolCallLog.length },
        })
        .select('id')
        .single()
      if (error) throw error
      draftId = draft.id
    } else {
      await supabase
        .from('content_drafts')
        .update({ content: finalContent, stage: 'finalized', updated_at: new Date().toISOString() })
        .eq('id', draftId)
    }

    await supabase.from('generation_history').insert({
      draft_id: draftId,
      step_name: 'full_pipeline',
      input_tokens: totalUsage.prompt_tokens,
      output_tokens: totalUsage.completion_tokens,
      tool_calls: toolCallLog,
      output: finalContent,
    })

    return new Response(
      JSON.stringify({ draft_id: draftId, content: finalContent, score, full_output: finalText, usage: totalUsage }),
      { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  }
})
