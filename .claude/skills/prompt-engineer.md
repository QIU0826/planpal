---
name: prompt-engineer
description: Optimize DeepSeek V4 prompts for the PlanPal Agent system. Use when Agent outputs are malformed, need better quality, or when tuning prompt behavior.
type: skill
---

# Prompt Engineer Skill

## When to use
- Agent outputs are malformed JSON
- Agent analysis quality is poor
- Need to adjust Agent behavior
- Adding new Agent capabilities
- User says "fix the prompt", "improve Agent output"

## Project Prompt files
- Understander prompt: `server/src/agent/prompts/understander.txt`
- Planner prompt: `server/src/agent/prompts/planner.txt`
- Executor prompt: `server/src/agent/prompts/executor.txt`
- Tool schemas: `server/src/tools/` (each tool defines its own schema)

## DeepSeek V4 specific tips
1. **JSON output**: Always add "不要用```json```包裹" at end of prompt
2. **Temperature**: Use 0.2-0.3 for structured output (PlanIntent, PlanResult), 0.4-0.5 for creative content (分享文案)
3. **Max tokens**: 4096 is usually enough; 8192 for Planner (多方案生成)
4. **Structured output**: Use explicit field descriptions in prompt, not just JSON Schema
5. **Chinese text**: DeepSeek V4 handles Chinese well, use Chinese prompts for Chinese output
6. **Long context**: DeepSeek V4 has 128K context, but quality degrades after ~50K. Keep prompts + tool results under 30K tokens
7. **ReAct loops**: Limit to 5 iterations per phase; force a decision on the 5th

## Prompt debugging workflow
1. Check raw LLM output in server logs
2. If JSON parse fails → check sanitizeJSON() output
3. If schema validation fails → check which field failed, adjust Schema or Prompt
4. If quality is poor → temperature too high/low, prompt too vague, missing examples
5. If Agent is too "creative" → lower temperature, add more constraints

## Prompt improvement checklist
- [ ] Is the role clearly defined?
- [ ] Are output constraints explicit?
- [ ] Is the JSON Schema example in the prompt?
- [ ] Are edge cases addressed (null fields, empty arrays, no results)?
- [ ] Is the "诚实性约束" present (admit ignorance over making up data)?
- [ ] Are tool calling instructions clear (which tool, when, with what params)?
- [ ] Are fallback behaviors specified (if no results → expand radius; if full → suggest alternatives)?
