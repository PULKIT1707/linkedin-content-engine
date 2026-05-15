export class BaseSkill {
  id = ''
  name = ''
  description = ''
  systemPrompt = ''
  pipeline = ['draft', 'score', 'revise', 'finalize']
  // Subset of available tools this skill should use
  tools = ['fetch_notion_brief', 'fetch_gdrive_doc', 'web_search']
}
