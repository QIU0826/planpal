---
name: bug-hunter
description: Find and fix bugs in the PlanPal codebase. Use when user says "find bugs", "debug", "fix this error", "something is wrong", "check for issues".
type: skill
---

# Bug Hunter Skill

## When to use
- User reports an error or unexpected behavior
- User asks to check code for bugs
- User wants to verify a fix
- After implementing new features — verify nothing broke

## Bug hunting checklist

### Frontend bugs
1. **Import errors**: Check all imports exist in package.json, all paths resolve
2. **React key props**: Every `.map()` must have a unique `key`
3. **State updates**: Check that useState setters are called correctly, no direct mutations
4. **Effect dependencies**: Check useEffect dependency arrays for missing deps
5. **Conditional rendering**: Check null/undefined guards, optional chaining
6. **Event handlers**: Check they're properly bound, not called on render
7. **TypeScript errors**: Run `npx tsc --noEmit` in client directory
8. **Network requests**: Check fetch URLs match backend routes, error handling exists
9. **SSE connection**: Check EventSource URL, reconnection logic, event type handling
10. **Tailwind classes**: Check for typos in class names, verify purged classes exist

### Backend bugs
1. **Missing dependencies**: Check all imports are in package.json
2. **Error handling**: Check try/catch around async operations, proper error responses
3. **API routes**: Check route paths match frontend fetch calls
4. **SSE events**: Check event type strings match between server and client
5. **TypeScript errors**: Run `npx tsc --noEmit` in server directory
6. **Environment variables**: Check .env has all required values
7. **Tool registration**: Check all tools are registered in ToolRegistry

### Common pitfalls in THIS project
1. DeepSeek V4 API responses need `sanitizeJSON()` before `JSON.parse()`
2. SSE events use specific type strings — must match between server emit and client listener
3. Mock data JSON files must be valid JSON (trailing commas banned)
4. Session state is in-memory Map — lost on server restart
5. Tools return mock data — test with ?demo=family for deterministic results
6. Agent orchestrator is async — all tool calls must be awaited

## Fix procedure
1. Read the error message carefully — it usually tells you exactly what's wrong
2. Find the file and line mentioned in the error
3. Read surrounding context (±10 lines)
4. Identify root cause, not symptom
5. Apply minimal fix
6. Verify with a test or curl
