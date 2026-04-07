---
name: "mcp-tool-discovery"
description: "Discover and use MCP tools at task start. Scan availableTools for MCP prefixes, apply domain-specific usage patterns, degrade gracefully to CLI when unavailable, and pass MCP context to spawned agents."
license: "MIT"
metadata:
  domain: "mcp-integration"
  confidence: "medium"
  source: "manual"
  compatibility: "GitHub Copilot CLI, VS Code Copilot Chat"
  triggers: [mcp, tools, github-mcp-server, trello, aspire, azure, notion, workiq]
  roles: [coordinator, developer]
---

## Context

MCP (Model Context Protocol) servers extend Squad with tools for external services. At task start, scan the `availableTools` list to discover which MCP servers are loaded. Discovery happens before dispatching agents so MCP context can be passed along in the `MCP TOOLS AVAILABLE` block.

## Patterns

### 1 — Scan for MCP prefixes at task start

At the beginning of any coordinator task, check for these well-known MCP prefixes:

| Prefix | Server | Purpose |
|--------|--------|---------|
| `github-mcp-server-*` | GitHub MCP | Issues, PRs, code search, Actions |
| `trello_*` | Trello MCP | Boards, cards, lists |
| `aspire_*` | Aspire MCP | .NET Aspire dashboard, service health |
| `azure_*` | Azure MCP | Resource management, deployments |
| `notion_*` | Notion MCP | Pages, databases, knowledge base |
| `workiq-*` | WorkIQ MCP | Teams messages, email, calendar |

**Scan idiom (coordinator prompt logic):**
```
Available MCP tools detected:
- github-mcp-server-search_code → GitHub code search available
- trello_get_board → Trello integration available
- aspire_get_resources → Aspire dashboard available
```

### 2 — Domain-specific usage patterns

**GitHub MCP (`github-mcp-server-*`):**
- Prefer `github-mcp-server-search_code` over `gh` CLI for cross-repo searches
- Use `github-mcp-server-list_issues` + `github-mcp-server-search_issues` for issue queries
- Use `github-mcp-server-pull_request_read` for PR diffs instead of `gh pr diff`
- Fall back to `gh` CLI when GitHub MCP is not available

**Trello (`trello_*`):**
- Use `trello_get_board` to read current board state before creating cards
- Check for duplicate cards with `trello_search_cards` before creating
- Always pass `boardId` from context, not hardcoded

**Aspire (`aspire_*`):**
- Use `aspire_get_resources` to enumerate running services before health checks
- Use `aspire_get_resource_logs` for recent error context
- Aspire MCP is typically only available in local dev; assume absent in CI

**Azure (`azure_*`):**
- Use `azure_list_resources` scoped to a specific resource group
- Never use Azure MCP for write operations without explicit user confirmation
- Prefer `azure_get_deployment` over CLI for structured deployment status

**Notion (`notion_*`):**
- Use `notion_search` before creating new pages to avoid duplicates
- Use `notion_get_database` to read schema before writing structured records

**WorkIQ (`workiq-*`):**
- Use `workiq-ask_work_iq` with a natural language query for Teams/email
- Always scope queries to a time window ("last 30 min", "today") to avoid large result sets
- WorkIQ is typically only available with a configured MCP server; assume absent

### 3 — Graceful degradation

When an MCP server is not available, fall back to CLI equivalents:

| MCP unavailable | Fallback |
|-----------------|---------|
| `github-mcp-server-*` | `gh issue list`, `gh pr list`, `gh search code` |
| `trello_*` | Notify user that Trello integration requires MCP config |
| `aspire_*` | `dotnet aspire dashboard` or skip Aspire checks |
| `azure_*` | `az` CLI commands |
| `notion_*` | Notify user that Notion integration requires MCP config |
| `workiq-*` | Skip Teams/email monitoring; log "WorkIQ MCP not available" |

**Degradation pattern:**
```
If workiq-ask_work_iq is not in availableTools:
  return { summary: 'WorkIQ MCP not available — skipping Teams scan' }
```

### 4 — Passing MCP context to spawned agents

When spawning a sub-agent (via `gh copilot suggest` or `ask`), include a `MCP TOOLS AVAILABLE` block in the prompt so the sub-agent knows which MCP tools it can use:

```
MCP TOOLS AVAILABLE:
- github-mcp-server-search_code (GitHub code search)
- trello_get_board, trello_create_card (Trello board management)

Use these tools where appropriate. If a tool is not listed above, assume it is unavailable and fall back to CLI equivalents.
```

This block should list only the tools actually confirmed present in `availableTools` — do not include tools that were not discovered.

## Examples

**Coordinator prompt preamble — MCP discovery:**
```
Before starting: scan your available tools for MCP prefixes.
If github-mcp-server-* tools are present, use them for GitHub operations.
If workiq-* tools are present, use them for Teams/email queries.
Pass the MCP TOOLS AVAILABLE block to any agents you spawn.
```

**Agent prompt — receiving MCP context:**
```
MCP TOOLS AVAILABLE:
- github-mcp-server-search_code
- github-mcp-server-list_issues

Use github-mcp-server-search_code for code search.
Fall back to `gh search code` if MCP tools are unavailable.
```

## Anti-Patterns

- **Assuming MCP is always available.** Always check `availableTools` first; the user may not have configured the MCP server.
- **Hardcoding MCP tool names in prompts** without checking availability. If the tool is absent, the agent errors silently or ignores the instruction.
- **Passing the full `availableTools` list** to spawned agents. Filter to only MCP tools relevant to the sub-task to keep prompts compact.
- **Using MCP write tools without confirmation** (Azure resource mutations, Notion page creation). Prefer read-then-confirm patterns.
- **Mixing MCP and CLI fallback in the same call.** Decide once which path to use; calling both wastes tool budget.
