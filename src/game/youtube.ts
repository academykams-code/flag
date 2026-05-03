// Lightweight YouTube Live Chat poller. Client-side, uses public API key.
// Restrict the key by HTTP referrer in Google Cloud Console.

interface YTChatMessage {
  id: string;
  username: string;
  avatarUrl: string;
  text: string;
  publishedAt: string;
}

let pollHandle: number | null = null;
let nextPageToken: string | undefined;
let activeLiveChatId: string | undefined;
let seenIds = new Set<string>();

async function getLiveChatId(videoId: string, apiKey: string): Promise<string | null> {
  const url = `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails&id=${videoId}&key=${apiKey}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`YouTube videos API: ${res.status}`);
  const data = await res.json();
  const item = data.items?.[0];
  return item?.liveStreamingDetails?.activeLiveChatId ?? null;
}

async function fetchChatPage(liveChatId: string, apiKey: string, pageToken?: string) {
  const params = new URLSearchParams({
    liveChatId,
    part: "snippet,authorDetails",
    key: apiKey,
  });
  if (pageToken) params.set("pageToken", pageToken);
  const url = `https://www.googleapis.com/youtube/v3/liveChat/messages?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`YouTube chat API: ${res.status}`);
  return res.json();
}

export interface YouTubePollerOptions {
  videoId: string;
  apiKey: string;
  onMessage: (m: YTChatMessage) => void;
  onError: (err: string) => void;
  onStatus: (status: "connecting" | "live" | "stopped" | "error") => void;
}

export async function startYouTubePoller(opts: YouTubePollerOptions) {
  stopYouTubePoller();
  opts.onStatus("connecting");
  try {
    const id = await getLiveChatId(opts.videoId, opts.apiKey);
    if (!id) {
      opts.onError("No active live chat for this video.");
      opts.onStatus("error");
      return;
    }
    activeLiveChatId = id;
    opts.onStatus("live");
    seenIds = new Set();
    nextPageToken = undefined;

    // First fetch primes nextPageToken; skip historical messages.
    const first = await fetchChatPage(id, opts.apiKey);
    nextPageToken = first.nextPageToken;
    (first.items || []).forEach((it: any) => seenIds.add(it.id));

    const tick = async () => {
      if (!activeLiveChatId) return;
      try {
        const data = await fetchChatPage(activeLiveChatId, opts.apiKey, nextPageToken);
        nextPageToken = data.nextPageToken;
        const items = data.items || [];
        for (const it of items) {
          if (seenIds.has(it.id)) continue;
          seenIds.add(it.id);
          opts.onMessage({
            id: it.id,
            username: it.authorDetails?.displayName ?? "Anon",
            avatarUrl: it.authorDetails?.profileImageUrl ?? "",
            text: it.snippet?.displayMessage ?? "",
            publishedAt: it.snippet?.publishedAt ?? new Date().toISOString(),
          });
        }
        const interval = Math.max(3000, data.pollingIntervalMillis || 5000);
        pollHandle = window.setTimeout(tick, interval);
      } catch (err: any) {
        opts.onError(err.message || "YouTube polling failed");
        opts.onStatus("error");
      }
    };
    pollHandle = window.setTimeout(tick, 3000);
  } catch (err: any) {
    opts.onError(err.message || "Failed to start YouTube poller");
    opts.onStatus("error");
  }
}

export function stopYouTubePoller() {
  if (pollHandle !== null) {
    clearTimeout(pollHandle);
    pollHandle = null;
  }
  activeLiveChatId = undefined;
  nextPageToken = undefined;
}
