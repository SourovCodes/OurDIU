// The chat's Durable Object class, for CHAT_DO in env.d.ts. The web project names
// the same class through its entry (apps/web/workers/chat-class.d.ts). A global
// declaration file can't import.
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
type ChatHubClass = import("./services/chat/chat-hub").ChatHub;
