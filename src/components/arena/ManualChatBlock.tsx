import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Send } from "lucide-react";
import { createOverlayBus, type OverlayBus } from "@/lib/overlayBus";

const SAMPLE_USERS = ["Alex", "Maya", "Kenji", "Sofia", "Diego", "Priya", "Jonas", "Lina"];
const SAMPLE_MSGS = ["hi!", "let's go!", "!boost", "!shield", "!heal", "!flag 🇮🇳", "GG"];

interface Props {
  userId: string;
  token?: string | null;
}

export function ManualChatBlock({ userId, token }: Props) {
  const [username, setUsername] = useState("Viewer1");
  const [text, setText] = useState("");
  const [log, setLog] = useState<{ u: string; m: string; t: number }[]>([]);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const busRef = useRef<OverlayBus | null>(null);

  useEffect(() => {
    channelRef.current = new BroadcastChannel(`flagsbattle.chat.${userId}`);
    return () => channelRef.current?.close();
  }, [userId]);

  useEffect(() => {
    if (!token) return;
    busRef.current = createOverlayBus(token);
    return () => {
      busRef.current?.close();
      busRef.current = null;
    };
  }, [token]);

  const send = (u: string, m: string) => {
    if (!u.trim() || !m.trim()) return;
    const payload = { username: u.trim(), text: m.trim() };
    channelRef.current?.postMessage(payload);
    busRef.current?.send("chat", payload);
    setLog((l) => [{ u: u.trim(), m: m.trim(), t: Date.now() }, ...l].slice(0, 30));
  };

  const burst = () => {
    SAMPLE_USERS.forEach((u, i) => {
      setTimeout(() => send(u, SAMPLE_MSGS[Math.floor(Math.random() * SAMPLE_MSGS.length)]), i * 200);
    });
  };

  return (
    <Card className="p-4 panel-glass space-y-3">
      <div className="flex items-center justify-between">
        <div className="font-display text-sm text-glow-cyan uppercase tracking-wider">Manual Chat</div>
        <span className="text-[10px] text-muted-foreground">Sends test messages to your overlay</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" className="h-9" />
        <Input
          className="col-span-2 h-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message (e.g. !flag 🇧🇷)"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              send(username, text);
              setText("");
            }
          }}
        />
      </div>
      <div className="flex gap-2 flex-wrap">
        <Button
          size="sm"
          onClick={() => {
            send(username, text);
            setText("");
          }}
          className="bg-gradient-to-r from-primary to-accent"
        >
          <Send className="h-4 w-4 mr-1" /> Send
        </Button>
        <Button size="sm" variant="outline" onClick={burst}>
          Simulate burst
        </Button>
        {SAMPLE_MSGS.slice(0, 5).map((m) => (
          <Button key={m} size="sm" variant="ghost" onClick={() => send(username, m)}>
            {m}
          </Button>
        ))}
      </div>
      {log.length > 0 && (
        <div className="space-y-1 max-h-32 overflow-y-auto text-xs border-t border-border pt-2">
          {log.map((l, i) => (
            <div key={i}>
              <span className="text-primary font-semibold">{l.u}:</span> {l.m}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
