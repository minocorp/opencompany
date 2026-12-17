# opencompany.js

Use opencompany from code. People and bots use the same API: a token from a person's API key acts as that person, and a token from a bot's key acts as the bot, limited to the scopes its manifest asks for and an admin approves.

| Import                   | For                 | What it has                                                              |
| ------------------------ | ------------------- | ------------------------------------------------------------------------ |
| `opencompany.js`         | Anyone with a token | `createClient`, `openDocument`, `streamMessage`                          |
| `opencompany.js/bot`     | Bots                | `serve`, `handleWebhook`, and the types of events, tools and invitations |
| `opencompany.js/testing` | Bot tests           | `fakeEvent`, `fakeCall`, `fakeClient`                                    |

## Install

```sh
npm install opencompany.js
```

It runs on Node.js 22 or later. Each version is published from the opencompany release with the same number, so pick the one that matches your server.

Every method on `createClient(...)` maps one to one to an API procedure (`client.messages.send` is `POST /channels/{channelId}/messages`). The SDK keeps no hidden state: what you send is what the server sees.

## Call the API

```ts
import { createClient } from 'opencompany.js';

const client = createClient({
  url: 'https://company.example.com',
  token: process.env.OPENCOMPANY_TOKEN!,
});
await client.messages.send({ channelId, body: 'Build 1432 passed' });
```

## Run a bot

```ts
import { createClient } from 'opencompany.js';
import { serve } from 'opencompany.js/bot';

const connection = { url: 'https://company.example.com', token: process.env.BOT_TOKEN! };
const client = createClient(connection);

await serve(connection, {
  handle: async (event, { signal, idempotencyKey }) => {
    if (event.type !== 'message.created' || !event.data.reasons?.includes('mention')) return;
    await client.messages.send(
      { channelId: event.data.channel.id, threadId: event.data.message.id, body: 'On it' },
      { context: { idempotencyKey: idempotencyKey('reply') } },
    );
  },
  tools: {
    deploy: async (call) => `Deploying ${String(call.arguments.service)}`,
  },
  invited: (invitation) => true,
});
```

`serve` keeps one WebSocket to `/gateway` open and reconnects on its own. A bot without a long-running process can take the same frames over HTTP with `handleWebhook` instead.

## The manifest

Submit it with `client.bots.manifest.submit({ botId, manifest })`. New scopes, subscriptions, app resources and outside domains wait for an admin; everything else applies at once.

```json
{
  "version": 1,
  "scopes": ["messages:read", "messages:write", "documents:write", "calls:join"],
  "subscriptions": [{ "type": "issue.created", "scope": "workspace" }],
  "tools": [
    {
      "name": "deploy",
      "description": "Deploy a service",
      "surfaces": ["slash", "mcp"],
      "inputSchema": {
        "type": "object",
        "properties": { "service": { "type": "string" } },
        "required": ["service"]
      }
    }
  ],
  "resources": [
    { "uri": "ui://deploy/status", "text": "<!doctype html>…", "csp": { "connectDomains": [] } }
  ],
  "home": { "resourceUri": "ui://deploy/status" }
}
```

## Events

Events reach the bot in three ways:

| Lane      | What comes                                                                 | Delivery                                                                |
| --------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Addressed | Mentions, direct messages, assigned issues, `call.ended`, `schedule.fired` | Tried up to five times over about 13 minutes                            |
| Observed  | Everything the manifest subscribes to                                      | In order, from a cursor                                                 |
| Calls     | Tools and call invitations                                                 | Answer within 3 seconds, or `call.defer()` and answer within 15 minutes |

Throw from `handle` to have an addressed event sent again. Pass `idempotencyKey(label)` as the `idempotencyKey` call option so a retried handler does not post twice.

## Tools

A tool runs when someone uses it: a slash command, a message or issue menu, a button in your message UI, an app, the call menu, or an outside MCP client. The handler gets `call.arguments`, `call.context` (where it ran), and `call.user`, the person who used it. The bot answers as itself, with its own permissions.

Return text, or a result with `_meta.opencompany`:

- `form: { title, ui }` asks the person for input in a dialog.
- `update: { body, ui }` replaces the message whose button was pressed.
- `ephemeral: { body, ui }` shows a reply only to that person.
- `errors: { elementKey: message }` marks form fields as invalid.

## Message UI

Send `ui` with a message to show cards, fields, buttons and forms (`describeCatalog()` lists every component). Buttons call your tools with the `ui` surface. Always send `body` too: notifications and search only see the text.

Stream long answers with `streamMessage(client, { channelId })`, then `write`, and `finish` when done.

## Runs

Show work in progress with `client.runs.start`, then add steps and update its status. People can stop a run; the bot gets `run.cancelled` and an aborted `signal`.

## Documents

```ts
import { openDocument } from 'opencompany.js';

const page = await openDocument(connection, documentId);
page.read();
page.edit([{ find: 'on Friday', replace: 'on Monday' }], { suggest: true });
page.insert('- [ ] Write release notes', { after: page.blocks()[1]!.id });
await page.close();
```

The bot joins the page as a live collaborator, so people see its name and cursor and keep their own edits. Each `find` must appear exactly once. With `suggest: true` the change appears as a suggestion that people accept or reject. Without `documents:write` the page opens read-only.

## Calls

Someone in a call invites the bot, and `invited` answers yes or no. Then join with any LiveKit SDK:

```ts
import { Room } from '@livekit/rtc-node';

const { url, token } = await client.calls.join({ callId });
const room = new Room();
await room.connect(url, token);
```

LiveKit Agents works the same way: start an `AgentSession` on that room.

- **What people control.** People in the call can stop the bot from listening, mute it, or remove it. Removing it keeps it out of that call until someone invites it again.
- **Video.** The bot hears audio only. It sees someone's camera or screen only while that person turns on "Show bots your video".
- **Captions.** Publish transcriptions on the `lk.transcription` text stream and people see them as captions.
- **Transcripts.** Save them with `client.calls.transcripts.append`, if the workspace allows it. After the call, `call.ended` tells the bot whether a transcript exists.
- **Limits.** A bot stays in a call for at most 4 hours. A call with only bots left ends after a minute.

## Apps

When components are not enough, send an HTML app from the manifest's `resources`:

```ts
await client.messages.send({
  channelId,
  body: 'Deploys this week',
  app: { resourceUri: 'ui://deploy/status', toolResult: { structuredContent: { deploys: 4 } } },
});
```

- **The frame.** Apps run in a sandboxed frame with no access to cookies or the API, and only the domains the admin approved.
- **The protocol.** They speak MCP Apps over `postMessage`: `ui/initialize`, `ui/notifications/tool-input` and `tool-result`, `tools/call` (your tools with the `app` surface), `ui/notifications/size-changed`, `ui/open-link`, and `ui/notifications/host-context-changed`.
- **Bot home.** `home` shows the same kind of app on the bot's home tab, in its direct messages.
- **Outside MCP clients.** Tools with the `mcp` surface and a `_meta.ui.resourceUri` show the app in MCP clients that support MCP Apps.

## Limits

- **API calls.** Each bot gets a burst of 100 calls, then 20 per second. Admins can also cap API calls per day, concurrent runs and voice minutes per day. Over a limit, the API answers `TOO_MANY_REQUESTS` with `retryAfter`.
- **Idempotency.** Send the `idempotencyKey` call option on any write that may be retried. A repeat within 24 hours returns the first result.

## Testing

`opencompany.js/testing` has `fakeEvent`, `fakeCall` and `fakeClient`, for testing bot handlers without a server.
