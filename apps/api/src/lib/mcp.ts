import { z } from "zod";

/**
 * A small, stateless Model Context Protocol server over Streamable HTTP
 * (https://modelcontextprotocol.io/specification): every POST carries JSON-RPC
 * messages and gets a JSON answer, with no session and no event stream, which is all
 * read-only tools need and fits a Worker (no Durable Object). Tools only; clients
 * that ask for resources or prompts get empty lists.
 */

/** Newest first; an unknown version asked for gets the newest. */
export const MCP_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;

export type McpTool<Env> = {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject;
  /** Returns what the tool found, sent to the model as JSON. */
  run: (args: never, env: Env) => Promise<unknown>;
};

/** A tool's failure the model should see and can recover from (a wrong id, say). */
export class McpToolError extends Error {}

type JsonRpcId = string | number | null;
type JsonRpcMessage = {
  jsonrpc?: unknown;
  id?: JsonRpcId;
  method?: unknown;
  params?: unknown;
};

type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: JsonRpcId; result: unknown }
  | {
      jsonrpc: "2.0";
      id: JsonRpcId;
      error: { code: number; message: string; data?: unknown };
    };

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const INTERNAL_ERROR = -32603;

function failure(
  id: JsonRpcId,
  code: number,
  message: string,
): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/** A tool's input as JSON Schema, without the `$schema` line clients don't need. */
export function inputSchemaOf(input: z.ZodObject) {
  const { $schema: _schema, ...schema } = z.toJSONSchema(input, {
    io: "input",
  });
  return schema;
}

export type McpServer<Env> = {
  name: string;
  title: string;
  version: string;
  /** Shown to the model on connect: what the server is for and how to use it. */
  instructions: string;
  tools: McpTool<Env>[];
};

async function answer<Env>(
  server: McpServer<Env>,
  message: JsonRpcMessage,
  env: Env,
): Promise<JsonRpcResponse | null> {
  const isRequest =
    message.id !== undefined &&
    (typeof message.id === "string" || typeof message.id === "number");
  if (message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    // A response from the client (to a request we never send) or junk.
    return isRequest
      ? failure(message.id!, INVALID_REQUEST, "Not a JSON-RPC 2.0 request")
      : null;
  }
  // Notifications (initialized, cancelled, …) need no answer.
  if (!isRequest) return null;
  const id = message.id!;
  const params = (
    message.params && typeof message.params === "object" ? message.params : {}
  ) as Record<string, unknown>;

  switch (message.method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const protocolVersion = MCP_PROTOCOL_VERSIONS.find((v) => v === asked)
        ? (asked as string)
        : MCP_PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: { tools: { listChanged: false } },
          serverInfo: {
            name: server.name,
            title: server.title,
            version: server.version,
          },
          instructions: server.instructions,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: server.tools.map((tool) => ({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: inputSchemaOf(tool.input),
            annotations: {
              title: tool.title,
              readOnlyHint: true,
              destructiveHint: false,
              idempotentHint: true,
              openWorldHint: false,
            },
          })),
        },
      };
    case "resources/list":
      return { jsonrpc: "2.0", id, result: { resources: [] } };
    case "resources/templates/list":
      return { jsonrpc: "2.0", id, result: { resourceTemplates: [] } };
    case "prompts/list":
      return { jsonrpc: "2.0", id, result: { prompts: [] } };
    case "tools/call": {
      const tool = server.tools.find((t) => t.name === params.name);
      if (!tool)
        return failure(id, INVALID_PARAMS, `Unknown tool: ${params.name}`);
      const parsed = tool.input.safeParse(params.arguments ?? {});
      if (!parsed.success) {
        return toolResult(id, z.prettifyError(parsed.error), true);
      }
      try {
        const found = await tool.run(parsed.data as never, env);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(found, null, 1) }],
            structuredContent: found,
          },
        };
      } catch (error) {
        if (error instanceof McpToolError)
          return toolResult(id, error.message, true);
        console.error(`MCP tool ${tool.name} failed`, error);
        return failure(id, INTERNAL_ERROR, "The tool failed; try again later");
      }
    }
    default:
      return failure(
        id,
        METHOD_NOT_FOUND,
        `Method not found: ${message.method}`,
      );
  }
}

function toolResult(
  id: JsonRpcId,
  text: string,
  isError: boolean,
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    result: { content: [{ type: "text", text }], isError },
  };
}

/** Headers browser-based MCP clients need: the server is public and cookie-free. */
export const MCP_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

/** Answers one POST: a JSON-RPC message or a batch of them. */
export async function handleMcpPost<Env>(
  server: McpServer<Env>,
  request: Request,
  env: Env,
): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(failure(null, PARSE_ERROR, "Invalid JSON"), {
      status: 400,
      headers: MCP_CORS_HEADERS,
    });
  }
  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as JsonRpcMessage[];
  if (
    messages.length === 0 ||
    messages.some((m) => !m || typeof m !== "object")
  )
    return Response.json(failure(null, INVALID_REQUEST, "Invalid request"), {
      status: 400,
      headers: MCP_CORS_HEADERS,
    });
  const answers = (
    await Promise.all(messages.map((m) => answer(server, m, env)))
  ).filter((a): a is JsonRpcResponse => a !== null);
  // Only notifications or responses: accepted, nothing to say.
  if (answers.length === 0)
    return new Response(null, { status: 202, headers: MCP_CORS_HEADERS });
  return Response.json(batch ? answers : answers[0], {
    headers: MCP_CORS_HEADERS,
  });
}
