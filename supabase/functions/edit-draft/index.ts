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

const PRESET_INSTRUCTIONS: Record<string, string> = {
  shorten: 'Cut this post to under 150 words. Keep the hook and the single strongest point. Remove everything else. Do not add new content.',
  casual: 'Rewrite this in a more casual, conversational tone — like a text to a smart friend. Shorter sentences. Less formal vocabulary. Same message, different register.',
  hook: 'Rewrite ONLY the first 1-2 sentences to make a stronger opening. The rest of the post stays exactly the same. The new hook should be a bold claim, a surprising stat, or a question that creates immediate curiosity.',
  data: 'Find a specific, relevant statistic or data point that supports the main claim in this post, and naturally weave it into the content. Cite the source inline. Do not change the overall structure.',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })

  try {
    const { content, instruction, preset, user_id, draft_id } = await req.json()
    if (!content) throw new Error('Missing content')

    const editInstruction = preset ? PRESET_INSTRUCTIONS[preset] : instruction
    if (!editInstruction) throw new Error('Missing instruction or preset')

    // Load user voice profile for context
    let voiceContext = ''
    if (user_id) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('voice_notes, linkedin_headline, industry')
        .eq('id', user_id)
        .single()
      if (profile?.voice_notes) voiceContext = `\n\nUser voice profile: ${profile.voice_notes}`
      if (profile?.linkedin_headline) voiceContext += `\nLinkedIn headline: ${profile.linkedin_headline}`
    }

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 800,
      temperature: 0.7,
      messages: [
        {
          role: 'system',
          content: `You are a LinkedIn post editor. Your job is to apply targeted edits to posts while preserving the author's voice and intent.${voiceContext}

Rules:
- Apply ONLY the requested edit. Do not make unrequested changes.
- Preserve the author's tone and vocabulary where possible.
- Keep hashtags from the original unless the edit specifically involves them.
- Return ONLY the edited post text — no explanation, no preamble, no "Here is the revised version:".`,
        },
        {
          role: 'user',
          content: `Edit instruction: ${editInstruction}\n\nOriginal post:\n${content}`,
        },
      ],
    })

    const revised = response.choices[0].message.content?.trim() ?? ''

    // Update draft in DB if draft_id provided
    if (draft_id) {
      await supabase
        .from('content_drafts')
        .update({ content: revised, updated_at: new Date().toISOString() })
        .eq('id', draft_id)
    }

    return new Response(
      JSON.stringify({
        content: revised,
        usage: {
          input_tokens: response.usage?.prompt_tokens ?? 0,
          output_tokens: response.usage?.completion_tokens ?? 0,
        },
      }),
      { headers: { 'Content-Type': 'application/json', ...CORS } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS },
    })
  }
})
