# PLANKA MCP Server

The most complete Model Context Protocol (MCP) server for [PLANKA](https://planka.app) kanban boards.  
Forked from [gogogadgetbytes/planka-mcp](https://github.com/gogogadgetbytes/planka-mcp).  

## Features

- **Most complete** v2 API support (v2.0.1)
- **Type-safe** with Zod validation
- **Optimized** for agent workflows: combined operations, sensible defaults
- **Agent-friendly conventions built in**: `@username` mentions that actually notify, unread-notification notices on tool results, task assignees and label names resolved for you
- **Safe-by-default**: risky tools are disabled in the default MCP client config and delete tools are blocked server-side
- **API key authentication** by default, with email/password fallback and automatic terms acceptance on first credential login
- **59 tools** covering cards, tasks, labels, comments, lists, notifications, members, users, attachments, custom fields, projects, boards, discovery, and admin (webhooks, notification services, SMTP config)
- Includes example agent rules

## Setup

Run directly:
```bash
npx @filcuk/planka-mcp
```

Install:
```bash
npm install @filcuk/planka-mcp
```

## Server Configuration

### Authentication

The server prefers **`PLANKA_API_KEY`** (recommended for agents). If no API key is set, it falls back to **`PLANKA_AGENT_EMAIL`** and **`PLANKA_AGENT_PASSWORD`**.

#### Generate an API key

Use a dedicated Planka user for your agent (not your personal account). The agent user must already exist and have accepted terms if your instance requires them.

**Option 1 — Planka admin UI (Planka v2+)**

1. Log in to Planka as an **admin**.
2. Open **Users** in the admin area.
3. Select the agent user.
4. Generate an API key from the user's API key actions.
5. Copy the key immediately — Planka shows the full key **only once**.

**Option 2 — REST API**

1. Log in as an admin and obtain a JWT (or use an existing admin session).
2. Find the agent user's ID (for example via `GET /api/users`).
3. Create a key:

```bash
curl -X POST "https://planka.example.com/api/users/USER_ID/api-key" \
  -H "Authorization: Bearer ADMIN_JWT"
```

4. Copy `included.apiKey` from the JSON response. It cannot be retrieved again later.

To rotate or revoke a key, use the same user management UI or update the user via the Planka API.

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `PLANKA_BASE_URL` | Yes | Your PLANKA server URL |
| `PLANKA_API_KEY` | Recommended | Agent API key (`X-Api-Key` header). Preferred over credentials. |
| `PLANKA_AGENT_EMAIL` | Fallback | Agent user email (used when `PLANKA_API_KEY` is not set) |
| `PLANKA_AGENT_PASSWORD` | Fallback | Agent user password (used when `PLANKA_API_KEY` is not set) |
| `PLANKA_TERMS_LANGUAGE` | No | Language for automatic terms acceptance on first credential login (default: `en-US`) |
| `PLANKA_ALLOW_DESTRUCTION` | No | Set to `true`, `1`, or `yes` to allow delete-category tools to run server-side (default: blocked) |
| `PLANKA_MAX_ATTACHMENT_MB` | No | Max file attachment upload/download size in MB (default: `15`) |
| `PLANKA_NOTIFICATION_HINTS` | No | Append an unread-notification notice to tool results (default: on; `false`/`0`/`no`/`off` disables) |
| `PLANKA_NOTIFICATION_HINT_TTL_SECONDS` | No | How long the unread count is cached between tool calls (default: `60`; `0` disables caching) |

### MCP Configuration

```json
{
  "mcpServers": {
    "planka": {
      "command": "npx",
      "args": ["@filcuk/planka-mcp"],
      "env": {
        "PLANKA_BASE_URL": "https://planka.example.com",
        "PLANKA_API_KEY": "your-api-key",
        "PLANKA_AGENT_EMAIL": "",
        "PLANKA_AGENT_PASSWORD": "",
        "PLANKA_ALLOW_DESTRUCTION": "false"
      },
      "disabledTools": [
        "planka_clear_custom_field_value",
        "planka_clear_list",
        "planka_delete_attachment",
        "planka_delete_board",
        "planka_delete_board_member",
        "planka_delete_card",
        "planka_delete_comment",
        "planka_delete_custom_field",
        "planka_delete_custom_field_group",
        "planka_delete_label",
        "planka_delete_list",
        "planka_delete_notification_service",
        "planka_delete_project",
        "planka_delete_project_manager",
        "planka_delete_task",
        "planka_delete_task_list",
        "planka_delete_user",
        "planka_delete_webhook",
        "planka_get_config",
        "planka_get_webhooks",
        "planka_modify_boards",
        "planka_modify_config",
        "planka_modify_notification_services",
        "planka_modify_project_managers",
        "planka_modify_projects",
        "planka_modify_users",
        "planka_modify_webhooks",
        "planka_remove_card_labels",
        "planka_remove_card_members"
      ]
    }
  }
}
```

- **`disabledTools`** in your MCP client config keeps delete tools out of the agent's tool list by default, but they remain visible in the editor so you can enable them when needed.
- **`PLANKA_ALLOW_DESTRUCTION`** controls server-side fallback that rejects delete-category tool calls even if the client enables them, unless explicitely allowed.
- `PLANKA_API_KEY` is used by default with fallback on `PLANKA_AGENT_EMAIL` / `PLANKA_AGENT_PASSWORD`. The server will log in automatically and accept terms on first use when required.

### Remote deployment (Docker)

Run as a **remote MCP server** over Streamable HTTP. Local `npx` / stdio mode is unchanged.

**Build and run:**

```bash
docker build -t planka-mcp .
docker run -p 3000:3000 \
  -e PLANKA_BASE_URL=https://planka.example.com \
  -e PLANKA_API_KEY=your-api-key \
  -e MCP_AUTH_TOKEN=your-mcp-auth-token \
  planka-mcp
```

Or with Docker Compose (set variables in a `.env` file):

```bash
docker compose up --build
```

**HTTP environment variables:**

| Variable | Required | Description |
|----------|----------|-------------|
| `MCP_AUTH_TOKEN` | Yes | Bearer token clients must send to access `/mcp` |
| `MCP_PORT` | No | Listen port (default: `3000`) |
| `MCP_HOST` | No | Listen host (default: `0.0.0.0`) |
| `MCP_PATH` | No | MCP endpoint path (default: `/mcp`) |

`GET /health` returns `200` for container health checks and does not require auth.

**Remote MCP client config:**

```json
{
  "mcpServers": {
    "planka": {
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer your-mcp-auth-token"
      }
    }
  }
}
```

Terminate TLS at a reverse proxy (nginx, Traefik, Caddy) in production. Do not expose the container directly on the public internet without HTTPS.

**Run HTTP mode without Docker:**

```bash
npm install @filcuk/planka-mcp
export PLANKA_BASE_URL=https://planka.example.com
export PLANKA_API_KEY=your-api-key
export MCP_AUTH_TOKEN=your-mcp-auth-token
npx planka-mcp-http
```

## Agent conventions

The server handles a few things agents usually get wrong, so you need fewer agent rules:

- **Mentions**: write `@username` or `@Full Name` in `planka_add_comment`. It is converted to PLANKA's `@[username](userId)` mention format so the person is notified (board members only). Names that can't be matched are reported back as `unresolvedMentions`.
- **Notifications**: the server sends instructions telling agents to check and act on notifications. While any are unread, successful tool results get a one-line notice (for example `Planka: 2 unread notifications (mention by Filip on "Card X", ...)`), cached for 60 seconds. Set `PLANKA_NOTIFICATION_HINTS=false` to turn it off. Agents only see the notice on their next Planka tool call; to react while idle, use a client-side schedule or loop.
- **Assignees**: tasks accept `{ name, assignee: "@username" }` in `planka_create_tasks` and `planka_create_card`, and `planka_update_task` takes `assignee`.
- **Labels**: label names are accepted wherever label IDs are. New labels are added after the last one, and creating a near-duplicate (`Bug` vs `bug!`) returns the existing label. Cards created without labels get a hint listing the board's labels.

## Available Tools

**Default** column: **On** = enabled in the default MCP client config; **Off** = disabled in `disabledTools` by default; **Blocked** = delete-category tool blocked server-side unless `PLANKA_ALLOW_DESTRUCTION=true` (also off in `disabledTools` by default).

### Navigation

| Tool | Description | Default |
|------|-------------|---------|
| `planka_get_structure` | Get projects, boards, and lists hierarchy | On |
| `planka_get_board` | Get a board with cards, labels (with positions), members, and custom fields | On |

### Projects & boards

| Tool | Description | Default |
|------|-------------|---------|
| `planka_modify_projects` | Create or update projects (incl. favorite, background, owner) | Off |
| `planka_delete_project` | Delete an empty project | Blocked |
| `planka_modify_boards` | Create or update boards (incl. view and card display settings) | Off |
| `planka_delete_board` | Delete a board and all its contents | Blocked |
| `planka_modify_project_managers` | List or add project managers on a project | Off |
| `planka_delete_project_manager` | Remove a project manager | Blocked |

### Cards

| Tool | Description | Default |
|------|-------------|---------|
| `planka_create_card` | Create a card with labels (IDs or names) and tasks (optionally assigned); hints at board labels when none are set | On |
| `planka_update_card` | Update card properties, subscription, stopwatch | On |
| `planka_move_card` | Move card to different list/position | On |
| `planka_duplicate_card` | Duplicate a card with tasks, labels, members, attachments, custom fields | On |
| `planka_get_card` | Get card details with tasks, comments, members, attachments | On |
| `planka_search_cards` | Search/filter cards in a list (with cursor pagination) | On |
| `planka_delete_card` | Delete a card | Blocked |

### Tasks

| Tool | Description | Default |
|------|-------------|---------|
| `planka_create_tasks` | Add tasks (checklist items) to a card, optionally with an assignee each | On |
| `planka_update_task` | Update task name, completion, position, assignee (`@username`, name, or ID), linked card | On |
| `planka_modify_task_lists` | Create or update named checklists on a card | On |
| `planka_delete_task` | Delete a task | Blocked |
| `planka_delete_task_list` | Delete a checklist and all its tasks | Blocked |

### Labels

| Tool | Description | Default |
|------|-------------|---------|
| `planka_modify_labels` | Create or update board labels; new labels go last, near-duplicates are reused | On |
| `planka_add_card_labels` | Add labels to a card by ID or name | On |
| `planka_delete_label` | Delete a board label | Blocked |
| `planka_remove_card_labels` | Remove labels from a card | Blocked |

### Comments

| Tool | Description | Default |
|------|-------------|---------|
| `planka_add_comment` | Add a comment to a card; `@username` / `@Full Name` become real mentions | On |
| `planka_get_comments` | Get comments on a card (authors and mentions included; optional `beforeId` cursor) | On |
| `planka_modify_comment` | Update a comment (pass `cardId` to convert `@` mentions) | On |
| `planka_delete_comment` | Delete a comment | Blocked |

### Notifications

| Tool | Description | Default |
|------|-------------|---------|
| `planka_get_notifications` | Get unread notifications for the agent user | On |
| `planka_mark_notifications_read` | Mark one notification, all of a card's notifications, or all as read | On |

### Lists

| Tool | Description | Default |
|------|-------------|---------|
| `planka_modify_lists` | Create or update lists; sort a list's cards; move a closed list's cards to archive | On |
| `planka_delete_list` | Delete a list | Blocked |
| `planka_clear_list` | Delete all cards in a trash list | Blocked |

### Members

| Tool | Description | Default |
|------|-------------|---------|
| `planka_get_board_members` | List board members with roles and membership IDs | On |
| `planka_get_users` | List or search users (admin/project owner), or get one by ID / `me` | On |
| `planka_modify_users` | Admin: create users; update profile, role, deactivation, email, username, password | Off |
| `planka_delete_user` | Admin: delete a user account | Blocked |
| `planka_add_card_members` | Add users to a card | On |
| `planka_modify_board_members` | Add or update board memberships | On |
| `planka_remove_card_members` | Remove users from a card | Blocked |
| `planka_delete_board_member` | Remove a user from a board | Blocked |

### Attachments

| Tool | Description | Default |
|------|-------------|---------|
| `planka_get_attachment` | Get attachment metadata; download file content as base64 (default max 15 MB, configurable) | On |
| `planka_modify_attachments` | Create or update link/file attachments (including link URL updates) | On |
| `planka_delete_attachment` | Delete an attachment | Blocked |

### Custom Fields

| Tool | Description | Default |
|------|-------------|---------|
| `planka_get_custom_fields` | Get custom field groups and fields (with IDs) for a project, board, or card | On |
| `planka_modify_custom_field_groups` | Create or update custom field groups (project base, board, or card) | On |
| `planka_modify_custom_fields` | Create or update custom field definitions | On |
| `planka_set_custom_field_value` | Set a custom field value by name | On |
| `planka_clear_custom_field_value` | Clear a custom field value | Blocked |
| `planka_delete_custom_field_group` | Delete a custom field group with its fields and values | Blocked |
| `planka_delete_custom_field` | Delete a custom field definition and its values | Blocked |

### Discovery

| Tool | Description | Default |
|------|-------------|---------|
| `planka_get_actions` | Get activity history for a board or card | On |

### Admin

Off by default. Secrets (webhook access tokens, SMTP password, notification service URLs) are never echoed back.

| Tool | Description | Default |
|------|-------------|---------|
| `planka_get_webhooks` | List instance webhooks | Off |
| `planka_modify_webhooks` | Create or update instance webhooks | Off |
| `planka_delete_webhook` | Delete a webhook | Blocked |
| `planka_modify_notification_services` | List, create, update, or test board/user notification services | Off |
| `planka_delete_notification_service` | Delete a notification service | Blocked |
| `planka_get_config` | Get instance SMTP configuration | Off |
| `planka_modify_config` | Update SMTP settings or send a test email | Off |

## Examples

### Cursor rules

Agents work best with explicit guardrails: which board to use, what they must not delete, and how cards should be placed. Copy the example rule into your project and customize the placeholders.

1. Copy [`examples/cursor-rule-planka-scope.mdc`](./examples/cursor-rule-planka-scope.mdc) to `.cursor/rules/` in the workspace where you use Planka.
2. Replace `YOUR_BOARD_ID`, `YOUR_BOARD_NAME`, and `YOUR_MCP_SERVER` with your values (find the board ID via `planka_get_structure` or `planka_get_board`).
3. Adjust the **Forbidden actions** and **Card placement** sections to match your workflow.

## Development

```bash
# Clone
git clone https://github.com/filcuk/planka-mcp.git
cd planka-mcp

# Run
npm install
npm run build
npm test
npm start
```

## Links

- [PLANKA](https://planka.app) - The kanban board
- [PLANKA Swagger](https://plankanban.github.io/planka/swagger-ui/swagger.json) - API reference
- [MCP SDK](https://github.com/modelcontextprotocol/sdk) - Model Context Protocol
- [Design Document](./DESIGN.md) - Technical design details
- [AGENTS.md](./AGENTS.md) - Contributor and agent guide
- [Publishing](./PUBLISH.md) - Release process
