import { BaseSkill } from './base'

export class ThoughtLeadershipSkill extends BaseSkill {
  id = 'thought-leadership'
  name = 'Thought Leadership'
  description = 'Share bold perspectives and forward-looking industry insights.'
  tools = ['fetch_notion_brief', 'fetch_gdrive_doc', 'web_search']
  systemPrompt = `You are a LinkedIn thought leadership ghostwriter. Write posts that are bold, specific, and draw on real industry dynamics. Avoid generic advice. Use short paragraphs. No hashtag spam. End with a question that invites discussion.`
}
