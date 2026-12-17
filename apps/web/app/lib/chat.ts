import {
  CHAT_FINAL_CLOSES,
  type ChatClientMessage,
  type ChatEndReason,
  type ChatErrorCode,
  type ChatMatch,
  type ChatServerMessage,
} from "@ourdiu/shared/chat";
import { useCallback, useEffect, useRef, useState } from "react";

// The browser's side of the chat (docs/PLAN.md, decision 77): one WebSocket to
// `/api/v1/chat/socket`, opened when the student starts, and what it has said.
// Messages live only in this tab.

export type ChatFind =
  | { mode: "anyone" }
  | { mode: "department" }
  | { mode: "course"; courseId: number };

export type ChatLine = {
  id: string;
  mine: boolean;
  text: string;
  at: number;
  hidden: boolean;
};

export type ChatState =
  | { phase: "start" }
  | { phase: "connecting"; find: ChatFind }
  | { phase: "waiting"; find: ChatFind; since: number }
  | {
      phase: "chat";
      find: ChatFind;
      chatId: string;
      match: ChatMatch;
      lines: ChatLine[];
      /** Their "typing" came in at this time; 0 once it's shown long enough. */
      typingAt: number;
      /** The last of my messages they've read. */
      seenId: string | null;
    }
  | {
      phase: "ended";
      find: ChatFind;
      chatId: string | null;
      reason: ChatEndReason | "lost";
      endedAt: number;
    }
  /** Refused for good: banned, not a DIU account, opened elsewhere, closed. */
  | { phase: "closed"; code: ChatErrorCode; message: string };

const PING_MS = 30_000;
const TYPING_EVERY_MS = 2_000;
const TYPING_SHOWN_MS = 3_500;

export function useChat(onError: (message: string) => void) {
  const [state, setState] = useState<ChatState>({ phase: "start" });
  const ws = useRef<WebSocket | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });
  const lastTyping = useRef(0);
  /** What the student is looking for now. */
  const findRef = useRef<ChatFind>({ mode: "anyone" });
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  });

  const send = useCallback((msg: ChatClientMessage | "ping") => {
    const socket = ws.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(msg === "ping" ? msg : JSON.stringify(msg));
    }
  }, []);

  const onMessage = useCallback(
    (msg: ChatServerMessage) => {
      const find = findRef.current;
      switch (msg.t) {
        case "hello":
          send({ t: "find", ...find } as ChatClientMessage);
          return;
        case "waiting":
          setState({ phase: "waiting", find, since: Date.now() });
          return;
        case "idle":
          setState((s) => (s.phase === "ended" ? s : { phase: "start" }));
          return;
        case "matched":
          setState({
            phase: "chat",
            find,
            chatId: msg.chatId,
            match: msg.match,
            lines: [],
            typingAt: 0,
            seenId: null,
          });
          return;
        case "msg":
          setState((s) =>
            s.phase === "chat"
              ? {
                  ...s,
                  typingAt: msg.mine ? s.typingAt : 0,
                  lines: [...s.lines, msg],
                }
              : s,
          );
          if (!msg.mine && document.visibilityState === "visible") {
            send({ t: "seen", id: msg.id });
          }
          return;
        case "typing": {
          const at = Date.now();
          setState((s) => (s.phase === "chat" ? { ...s, typingAt: at } : s));
          // "Typing…" goes away unless they keep typing.
          setTimeout(
            () =>
              setState((s) =>
                s.phase === "chat" && s.typingAt === at
                  ? { ...s, typingAt: 0 }
                  : s,
              ),
            TYPING_SHOWN_MS,
          );
          return;
        }
        case "seen":
          setState((s) => (s.phase === "chat" ? { ...s, seenId: msg.id } : s));
          return;
        case "ended":
          setState({
            phase: "ended",
            find,
            chatId: msg.chatId,
            reason: msg.reason,
            endedAt: Date.now(),
          });
          return;
        case "error":
          if (msg.code === "NO_DEPARTMENT" || msg.code === "NO_COURSE") {
            setState({ phase: "start" });
          }
          errorRef.current(msg.message);
      }
    },
    [send],
  );

  /** Connects (if needed) and looks for someone. */
  const start = useCallback(
    (find: ChatFind) => {
      findRef.current = find;
      const socket = ws.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        send({ t: "find", ...find } as ChatClientMessage);
        setState({ phase: "connecting", find });
        return;
      }
      setState({ phase: "connecting", find });
      const url = new URL("/api/v1/chat/socket", window.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      const next = new WebSocket(url);
      ws.current = next;
      let finalError: { code: ChatErrorCode; message: string } | null = null;
      const ping = setInterval(() => send("ping"), PING_MS);
      next.onmessage = (event) => {
        if (event.data === "pong") return;
        const msg = JSON.parse(String(event.data)) as ChatServerMessage;
        if (msg.t === "error") {
          finalError = { code: msg.code, message: msg.message };
        }
        onMessage(msg);
      };
      next.onclose = (event) => {
        clearInterval(ping);
        if (ws.current === next) ws.current = null;
        if (CHAT_FINAL_CLOSES.includes(event.code)) {
          setState({
            phase: "closed",
            code: finalError?.code ?? "CLOSED",
            message: finalError?.message ?? "The chat closed",
          });
          return;
        }
        // The chat ends a chat whose connection dropped.
        setState((s) =>
          s.phase === "chat" ||
          s.phase === "waiting" ||
          s.phase === "connecting"
            ? {
                phase: "ended",
                find: s.find,
                chatId: s.phase === "chat" ? s.chatId : null,
                reason: "lost",
                endedAt: Date.now(),
              }
            : s,
        );
      };
    },
    [onMessage, send],
  );

  const cancel = useCallback(() => {
    send({ t: "cancel" });
    setState({ phase: "start" });
  }, [send]);

  const leave = useCallback(() => send({ t: "leave" }), [send]);

  const say = useCallback((text: string) => send({ t: "msg", text }), [send]);

  const typing = useCallback(() => {
    const now = Date.now();
    if (now - lastTyping.current < TYPING_EVERY_MS) return;
    lastTyping.current = now;
    send({ t: "typing" });
  }, [send]);

  /** Back to choosing who to meet. */
  const reset = useCallback(() => setState({ phase: "start" }), []);

  // Seen once the tab is back in view.
  useEffect(() => {
    const onVisible = () => {
      const s = stateRef.current;
      if (document.visibilityState !== "visible" || s.phase !== "chat") return;
      const theirs = [...s.lines].reverse().find((l) => !l.mine);
      if (theirs) send({ t: "seen", id: theirs.id });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [send]);

  useEffect(() => () => ws.current?.close(), []);

  return { state, start, cancel, leave, say, typing, reset };
}
