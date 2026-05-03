// Anonymous Twitch IRC chat reader. No API key required — uses the
// documented `justinfan` anonymous nick pattern over Twitch's IRC-over-WS
// gateway. Parses IRCv3 PRIVMSG frames into chat messages.

export interface TwitchChatMessage {
  id: string;
  username: string;
  avatarUrl: string;
  text: string;
  publishedAt: string;
}

export interface TwitchPollerOptions {
  channel: string; // Twitch channel login (lowercase)
  onMessage: (m: TwitchChatMessage) => void;
  onError: (err: string) => void;
  onStatus: (status: "connecting" | "live" | "stopped" | "error") => void;
}

let socket: WebSocket | null = null;
let reconnectTimer: number | null = null;
let manualStop = false;

export function startTwitchPoller(opts: TwitchPollerOptions) {
  stopTwitchPoller();
  manualStop = false;
  const channel = opts.channel.trim().toLowerCase().replace(/^#/, "");
  if (!channel) {
    opts.onError("Twitch: channel name is required");
    opts.onStatus("error");
    return;
  }

  const connect = () => {
    opts.onStatus("connecting");
    try {
      socket = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
    } catch (err: any) {
      opts.onError(err.message || "WebSocket failed to open");
      opts.onStatus("error");
      return;
    }
    const ws = socket;

    ws.onopen = () => {
      const anonNick = `justinfan${Math.floor(Math.random() * 90000 + 10000)}`;
      ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
      ws.send(`NICK ${anonNick}`);
      ws.send(`JOIN #${channel}`);
      opts.onStatus("live");
    };

    ws.onmessage = (evt) => {
      String(evt.data).split("\r\n").forEach((line) => {
        if (!line) return;
        if (line.startsWith("PING")) {
          ws.send("PONG :tmi.twitch.tv");
          return;
        }
        const parsed = parsePrivmsg(line);
        if (parsed) opts.onMessage(parsed);
      });
    };

    ws.onerror = () => {
      opts.onError("Twitch IRC socket error");
      opts.onStatus("error");
    };

    ws.onclose = () => {
      if (manualStop) {
        opts.onStatus("stopped");
        return;
      }
      opts.onStatus("connecting");
      reconnectTimer = window.setTimeout(connect, 4000);
    };
  };

  connect();
}

export function stopTwitchPoller() {
  manualStop = true;
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (socket) {
    try { socket.close(); } catch { /* noop */ }
    socket = null;
  }
}

function parsePrivmsg(line: string): TwitchChatMessage | null {
  let rest = line;
  const tags: Record<string, string> = {};
  if (rest.startsWith("@")) {
    const sp = rest.indexOf(" ");
    const tagStr = rest.slice(1, sp);
    rest = rest.slice(sp + 1);
    tagStr.split(";").forEach((kv) => {
      const eq = kv.indexOf("=");
      if (eq > -1) tags[kv.slice(0, eq)] = kv.slice(eq + 1);
    });
  }
  if (!rest.startsWith(":")) return null;
  const sp1 = rest.indexOf(" ");
  const prefix = rest.slice(1, sp1);
  rest = rest.slice(sp1 + 1);
  if (!rest.startsWith("PRIVMSG ")) return null;
  const colon = rest.indexOf(" :");
  if (colon < 0) return null;
  const text = rest.slice(colon + 2);
  const username = tags["display-name"] || prefix.split("!")[0] || "viewer";
  return {
    id: tags["id"] || `${Date.now()}-${Math.random()}`,
    username,
    avatarUrl: "",
    text,
    publishedAt: new Date().toISOString(),
  };
}