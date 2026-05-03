// StreamElements Astro WebSocket chat reader.
//
// Connects to wss://astro.streamelements.com/ and subscribes to the
// `channel.chat.message` topic. The same socket relays chat from whichever
// platform the StreamElements channel is connected to (Twitch *and* YouTube,
// Kick, Trovo). YouTube messages come through automatically as long as the
// streamer has YouTube linked in their StreamElements dashboard and the
// stream is public.
//
// Auth: a JWT or Overlay Token from the StreamElements dashboard is required.
//   Dashboard → click avatar (top-right) → pick channel → JWT/Overlay Token.
// Room: the StreamElements channel ID (24-char Mongo ObjectId).
//   Dashboard → Account → Channel → "Channel ID".
//
// Docs: https://docs.streamelements.com/websockets

export interface SEChatMessage {
  id: string;
  username: string;
  avatarUrl: string;
  text: string;
  publishedAt: string;
  platform: "twitch" | "youtube" | "kick" | "trovo" | "unknown";
}

export interface StreamElementsPollerOptions {
  channelId: string; // StreamElements channel/room ID
  token: string;     // JWT or Overlay/API token
  tokenType?: "jwt" | "apikey" | "oauth2";
  onMessage: (m: SEChatMessage) => void;
  onError: (err: string) => void;
  onStatus: (status: "connecting" | "live" | "stopped" | "error") => void;
}

let socket: WebSocket | null = null;
let reconnectTimer: number | null = null;
let manualStop = false;
let reconnectToken: string | undefined;

export function startStreamElementsPoller(opts: StreamElementsPollerOptions) {
  stopStreamElementsPoller();
  manualStop = false;
  const channelId = opts.channelId.trim();
  const token = opts.token.trim();
  const tokenType = opts.tokenType ?? "jwt";
  if (!channelId || !token) {
    opts.onError("StreamElements: channel ID and token are required");
    opts.onStatus("error");
    return;
  }

  const connect = () => {
    opts.onStatus("connecting");
    const url = reconnectToken
      ? `wss://astro.streamelements.com/?reconnect_token=${encodeURIComponent(reconnectToken)}`
      : "wss://astro.streamelements.com/";
    try {
      socket = new WebSocket(url);
    } catch (err: any) {
      opts.onError(err.message || "WebSocket failed to open");
      opts.onStatus("error");
      return;
    }
    const ws = socket;

    ws.onopen = () => {
      // Wait for the welcome message before subscribing.
    };

    ws.onmessage = (evt) => {
      let msg: any;
      try { msg = JSON.parse(String(evt.data)); } catch { return; }

      if (msg.type === "welcome") {
        // Subscribe to chat.
        ws.send(JSON.stringify({
          type: "subscribe",
          nonce: `sub-${Date.now()}`,
          data: {
            topic: "channel.chat.message",
            room: channelId,
            token,
            token_type: tokenType,
          },
        }));
        return;
      }

      if (msg.type === "response") {
        if (msg.error) {
          opts.onError(`StreamElements: ${msg.error} — ${msg.data?.message ?? ""}`);
          opts.onStatus("error");
        } else {
          opts.onStatus("live");
        }
        return;
      }

      if (msg.type === "reconnect") {
        reconnectToken = msg.data?.reconnect_token;
        // Server will close — onclose handles the reopen.
        return;
      }

      if (msg.type === "message" && msg.topic === "channel.chat.message") {
        const parsed = parseChatMessage(msg);
        if (parsed) opts.onMessage(parsed);
      }
    };

    ws.onerror = () => {
      opts.onError("StreamElements socket error");
      opts.onStatus("error");
    };

    ws.onclose = () => {
      if (manualStop) {
        opts.onStatus("stopped");
        return;
      }
      // Auto-reconnect with small backoff.
      opts.onStatus("connecting");
      reconnectTimer = window.setTimeout(connect, 4000);
    };
  };

  connect();
}

export function stopStreamElementsPoller() {
  manualStop = true;
  reconnectToken = undefined;
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (socket) {
    try { socket.close(); } catch { /* noop */ }
    socket = null;
  }
}

// Normalize the platform-specific payload shapes into our SEChatMessage.
function parseChatMessage(envelope: any): SEChatMessage | null {
  const id = envelope.id || `${Date.now()}-${Math.random()}`;
  const ts = envelope.ts || new Date().toISOString();
  const d = envelope.data;
  if (!d) return null;

  // YouTube payload: { authorDetails, snippet }
  if (d.snippet && d.authorDetails) {
    const text = d.snippet.displayMessage
      || d.snippet.textMessageDetails?.messageText
      || "";
    if (!text) return null;
    return {
      id,
      username: d.authorDetails.displayName || "viewer",
      avatarUrl: d.authorDetails.profileImageUrl || "",
      text,
      publishedAt: d.snippet.publishedAt || ts,
      platform: "youtube",
    };
  }

  // Twitch payload: { chatter_user_name, message: { text, fragments } }
  if (d.chatter_user_name || d.chatter_user_login) {
    const text =
      d.message?.text
      || d.message?.fragments?.map((f: any) => f.text).join("") || "";
    if (!text) return null;
    return {
      id,
      username: d.chatter_user_name || d.chatter_user_login || "viewer",
      avatarUrl: "",
      text,
      publishedAt: ts,
      platform: "twitch",
    };
  }

  // Kick payload: { sender: { username }, content }
  if (d.sender && typeof d.content === "string") {
    return {
      id,
      username: d.sender.username || "viewer",
      avatarUrl: d.sender.profile_picture || "",
      text: d.content,
      publishedAt: ts,
      platform: "kick",
    };
  }

  // Trovo payload: { data: { display_name, text } }
  if (d.data && (d.data.display_name || d.data.username)) {
    return {
      id,
      username: d.data.display_name || d.data.username || "viewer",
      avatarUrl: d.data.avatar || "",
      text: d.data.text || "",
      publishedAt: ts,
      platform: "trovo",
    };
  }

  return null;
}