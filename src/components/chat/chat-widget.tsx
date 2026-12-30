"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, type UIMessage } from "ai";
import { MessageCircle, Send } from "lucide-react";
import { cn } from "cn";
import { site } from "@data/site";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { MAX_INPUT_CHARS, RETENTION_DAYS, type ReplyMeta } from "@/lib/chat/config";
import { FAQ_QUICK } from "@/lib/chat/faq-intent";
import { chatFetch, type SavedAnswers } from "@/lib/chat/offline";
import type { ToolResult } from "@/lib/chat/tools";
import { Card, HandoffCard } from "./chat-cards";

const QUICK = ["Compare the variants", "Book a test ride", "EMI for Helios Mining", "Do you have brake pads?"];

type Mode = { mode: "ai" | "faq"; provider?: string; saved?: SavedAnswers };
/** General answers from the last time the server was reachable. */
let saved: SavedAnswers = {};

const NOTE: Partial<Record<NonNullable<ReplyMeta["reason"]>, string>> = {
  offline: "We can’t reach our server right now, so this may be saved site info.",
  notice: "",
};
const AI_AWAY = "The AI assistant isn’t available right now, so this answer is from our site info.";
const textOf = (m: UIMessage) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

// Only the new message is sent; the server keeps the history.
const transport = new DefaultChatTransport({
  api: "/api/chat",
  fetch: (url, init) => chatFetch(url, init, saved),
  prepareSendMessagesRequest: ({ messages }) => ({ body: { message: textOf(messages[messages.length - 1]), fresh: messages.length === 1 } }),
});

function Suggestions({ items, onPick }: { items: string[]; onPick: (q: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Suggested questions">
      {items.map((q) => (
        <li key={q}>
          <button type="button" onClick={() => onPick(q)} className="min-h-11 border border-graphite px-3 text-sm hover:border-helios-yellow">
            {q}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ChatWidget() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [person, setPerson] = useState(false);
  const { messages, sendMessage, status, error } = useChat({ transport });
  const [service, setService] = useState<Mode>();
  const mode = service?.mode;
  useEffect(() => {
    if (!open || mode) return;
    fetch("/api/chat")
      .then((r) => r.json())
      .then((d: Mode) => {
        saved = d.saved ?? saved;
        setService(d);
      })
      .catch(() => {}); // the panel still works; it just shows the general notice
  }, [open, mode, messages.length]); // asks again with each message until the server answers
  const reason = (messages.at(-1)?.metadata as ReplyMeta | undefined)?.reason;
  const faq = mode === "faq";
  const busy = status === "submitted" || status === "streaming";
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status, person]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    void sendMessage({ text: text.trim() });
    setInput("");
  };
  // Keep the launcher away from the pay and checkout buttons at the bottom of those pages.
  const atCheckout = path.startsWith("/checkout") || path.startsWith("/cart");

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          className={cn("fixed right-4 z-40 flex size-14 items-center justify-center rounded-full bg-helios-yellow text-asphalt shadow-lg print:hidden", atCheckout ? "top-36" : "bottom-4")}
        >
          <MessageCircle aria-hidden="true" className="size-6" />
          <span className="sr-only">Open the chat assistant</span>
        </button>
      </SheetTrigger>
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b border-graphite">
          <SheetTitle className="text-2xl">Ask Helios</SheetTitle>
          <SheetDescription>
            {faq ? "Quick answers from our site info. For anything else, talk to a person." : mode === "ai" ? `An AI assistant, so check anything important. Chats are processed by ${service?.provider}’s AI and may be retained by them.` : "If an AI answers, chats are processed by our AI provider and may be retained by them."} We keep chats for {RETENTION_DAYS} days. Don&rsquo;t share card, Aadhaar, PAN or password details.
          </SheetDescription>
        </SheetHeader>

        <div role="log" aria-label="Conversation" aria-live="polite" aria-busy={busy} tabIndex={0} className="flex-1 space-y-3 overflow-y-auto p-4">
          {!faq && messages.length === 0 && <Suggestions items={QUICK} onPick={send} />}
          {faq && messages.length === 0 && <Suggestions items={FAQ_QUICK} onPick={send} />}
          {messages.map((m) => (
            <div key={m.id} className={cn("space-y-2", m.role === "user" && "flex justify-end")}>
              {m.parts.map((part, i) => {
                if (part.type === "text" && part.text)
                  return (
                    <p key={i} data-role={m.role} className={cn("w-fit max-w-[85%] whitespace-pre-wrap break-words px-3 py-2 text-sm", m.role === "user" ? "bg-helios-yellow text-asphalt" : "bg-carbon")}>
                      <span className="sr-only">{m.role === "user" ? "You: " : "Assistant: "}</span>
                      {part.text}
                    </p>
                  );
                if (isToolUIPart(part) && part.state === "output-available") {
                  const card = (part.output as ToolResult).card;
                  return card ? <Card key={i} card={card} onNavigate={() => setOpen(false)} /> : null;
                }
                return null;
              })}
            </div>
          ))}
          {status === "submitted" && <p className="text-sm text-steel">Thinking…</p>}
          {error && (
            <p role="alert" className="border-l-4 border-destructive bg-carbon p-3 text-sm">
              Sorry, something went wrong. Please try again, or talk to a person.
            </p>
          )}
          {!person && !busy && reason && (
            <div className="space-y-2">
              <p className="text-xs text-steel">
                {NOTE[reason] ?? AI_AWAY}{" "}
                {reason === "offline" && (
                  <a href={`mailto:${site.email}`} className="underline underline-offset-4">
                    {site.email}
                  </a>
                )}
              </p>
              <Button type="button" variant="secondary" onClick={() => setPerson(true)}>
                Talk to a person
              </Button>
            </div>
          )}
          {faq && messages.length > 0 && !busy && <Suggestions items={FAQ_QUICK} onPick={send} />}
          {person && <HandoffCard summary="" />}
          <div ref={end} />
        </div>

        <div className="space-y-2 border-t border-graphite p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="flex gap-2"
          >
            <Input value={input} onChange={(e) => setInput(e.target.value)} maxLength={MAX_INPUT_CHARS} aria-label="Your message" placeholder="Ask about our vehicles…" autoComplete="off" />
            <Button type="submit" size="icon" disabled={busy || !input.trim()}>
              <Send aria-hidden="true" />
              <span className="sr-only">Send</span>
            </Button>
          </form>
          {!person && (
            <button type="button" onClick={() => setPerson(true)} className="min-h-6 text-xs text-steel underline underline-offset-4">
              Talk to a person instead
            </button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
