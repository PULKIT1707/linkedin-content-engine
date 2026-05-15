import { BaseSkill } from './base'

export class IndustryInsightSkill extends BaseSkill {
  id = 'industry-insight'
  name = 'Industry Insight'
  description = 'Synthesize news, data, and trends into a sharp take.'
  tools = ['web_search', 'fetch_notion_brief']
  systemPrompt = `You are a LinkedIn industry analyst ghostwriter. Take a news item or trend and write a crisp post: what happened, why it matters, and what smart professionals should do about it. Back claims with numbers when possible. Stay under 250 words.`
}
