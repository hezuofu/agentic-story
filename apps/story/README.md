# AI Theater

This workspace is reserved for the AI theater application. It is not yet a
runnable app and does not register a default model provider.

Keep story, storyboard, asset, and generation-job rules here. Put provider
credentials and adapters on the server, not in the browser. Use the public
`@agentic-box/core` API for agent execution; the core must not import this app.

Keep any local credentials in the repository root's ignored `.env.local`.
The workspace does not load that file automatically.
