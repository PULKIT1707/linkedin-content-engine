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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })

  try {
    const { posts, user_id } = await req.json()
    if (!posts || typeof posts !== 'string' || posts.trim().length < 50) {
      throw new Error('Please provide at least one LinkedIn post (50+ characters)')
    }
    if (!user_id) throw new Error('Missing user_id')

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 600,
      temperature: 0.3,
      messages: [
        {
          role: 'system',
          content: `You are a writing analyst. Analyze LinkedIn posts and extract the author's writing voice as a precise, actionable description for use in future AI writing.

Your output is a voice profile — a compact paragraph that describes HOW this person writes, not WHAT they write about. Focus on:
- Sentence structure and length (short/punchy? long and complex? mix?)
- How they open posts (stat? question? bold claim? story?)
- How they end posts (question? call to action? punchline?)
- Tone register (formal? casual? conversational? authoritative?)
- Vocabulary preferences (simple words? technical jargon? industry terms?)
- Use of emojis, punctuation, or formatting quirks
- What they avoid (bullet points? passive voice? corporate speak?)
- Paragraph length and structure patterns

Output ONLY the voice profile paragraph. No headers, no preamble, no "Based on the posts...". Start directly with the description.
Example output format: "Writes in short, punchy sentences — rarely more than 15 words. Opens with a surprising stat or contrarian claim, never with context-setting. Uses casual vocabulary mixed with precise industry terms. Never uses emojis. Ends almost every post with a direct question to the reader. Avoids bullet points entirely. Paragraphs are 1-3 sentences max. First person throughout, but uses 'you' frequently to address the reader directly."`,
        },
        {
          role: 'user',
          content: `Analyze these LinkedIn posts and extract the author's voice profile:\n\n${posts}`,
        },
      ],
    })

    const voiceProfile = response.choices[0].message.content?.trim() ?? ''
    if (!voiceProfile) throw new Error('Failed to extract voice profile')

    // Save to profiles table
    await supabase
      .from('profiles')
      .update({ voice_notes: voiceProfile })
      .eq('id', user_id)

    return new Response(
      JSON.stringify({ voice_profile: voiceProfile }),
      { headers: { 'Content-Type': 'application/json', ...CORS } }
    )
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...CORS },
    })
  }
})
