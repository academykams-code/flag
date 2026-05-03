import { useState } from "react";
import type { GameEngine } from "@/game/engine";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronUp, ChevronDown, Send } from "lucide-react";

interface ManualChatProps {
  engine: GameEngine;
}

const SAMPLE_USERS = ["Alex", "Maya", "Kenji", "Sofia", "Diego", "Priya", "Jonas", "Lina"];
const SAMPLE_MSGS = ["hi!", "let's go!", "!boost", "!shield", "!heal", "!flag 🇮🇳", "GG"];

export function ManualChatPanel({ engine }: ManualChatProps) {
  const [open, setOpen] = useState(true);
  const [username, setUsername] = useState("Viewer1");
  const [text, setText] = useState("");

  const send = () => {
    if (!username.trim() || !text.trim()) return;
    engine.handleChat(username.trim(), null, text.trim());
    setText("");
  };

  const sendQuick = (msg: string) => {
    engine.handleChat(username.trim() || "Viewer1", null, msg);
  };

  const simulateBurst = () => {
    SAMPLE_USERS.forEach((u, i) => {
      setTimeout(() => {
        engine.handleChat(u, null, SAMPLE_MSGS[Math.floor(Math.random() * SAMPLE_MSGS.length)]);
      }, i * 250);
    });
  };

  return (
    <div className="absolute bottom-3 right-3 z-30 panel-glass rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-3 py-2 border-b border-border hover:bg-muted/30"
      >
        <span className="font-display text-xs uppercase tracking-widest text-glow-cyan">Chat</span>
        {open ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </button>
      {open && (
        <div className="p-3 space-y-2">
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            className="h-8 text-xs"
          />
          <div className="flex gap-1.5">
            <Input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") send();
              }}
              placeholder="Type a message or !command"
              className="h-8 text-xs flex-1"
            />
            <Button size="sm" onClick={send} className="h-8 w-8 p-0">
              <Send size={12} />
            </Button>
          </div>
          <div className="flex flex-wrap gap-1">
            {["!boost", "!shield", "!heal"].map((c) => (
              <button
                key={c}
                onClick={() => sendQuick(c)}
                className="text-[10px] font-display uppercase px-2 py-1 rounded bg-muted/40 border border-border hover:border-primary/60"
              >
                {c}
              </button>
            ))}
          </div>
          <Button size="sm" variant="secondary" onClick={simulateBurst} className="w-full h-7 text-[10px]">
            Submit
          </Button>
        </div>
      )}
    </div>
  );
}
