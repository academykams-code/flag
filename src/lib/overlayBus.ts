// Cross-process bridge between the dashboard and the live overlay (OBS browser
// source / external tab). BroadcastChannel only works within the same browser
// process, so we mirror everything over a Supabase Realtime broadcast channel
// keyed by the user's overlay token.
import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

export type BusEvent = "settings" | "command" | "theme" | "chat" | "hello" | "chatStatus";

type SharedBus = {
  channel: RealtimeChannel;
  subscribed: boolean;
  ready: boolean;
  closed: boolean;
  refs: number;
  pendingOutbound: Array<{ event: BusEvent; payload: any }>;
};

const busByToken = new Map<string, SharedBus>();

export function createOverlayBus(token: string) {
  let shared = busByToken.get(token);
  if (!shared) {
    shared = {
      channel: supabase.channel(`overlay:${token}`, {
        config: { broadcast: { self: false, ack: false } },
      }),
      subscribed: false,
      ready: false,
      closed: false,
      refs: 0,
      pendingOutbound: [],
    };
    busByToken.set(token, shared);
  }
  shared.refs += 1;

  const ensureSubscribed = () => {
    if (shared.subscribed) return;
    shared.subscribed = true;
    shared.channel.subscribe((status) => {
      if (shared.closed) return;
      if (status !== "SUBSCRIBED") return;
      shared.ready = true;
      while (shared.pendingOutbound.length > 0) {
        const next = shared.pendingOutbound.shift();
        if (!next) break;
        shared.channel.send({ type: "broadcast", event: next.event, payload: next.payload });
      }
    });
  };

  const on = (event: BusEvent, cb: (payload: any) => void) => {
    shared.channel.on("broadcast", { event }, ({ payload }) => cb(payload));
    ensureSubscribed();
    return () => {
      // no per-handler removal API; channel is cleaned on close()
    };
  };

  const send = (event: BusEvent, payload: any) => {
    ensureSubscribed();
    if (!shared.ready) {
      shared.pendingOutbound.push({ event, payload });
      return;
    }
    shared.channel.send({ type: "broadcast", event, payload });
  };

  const close = () => {
    shared.refs -= 1;
    if (shared.refs > 0) return;
    shared.closed = true;
    shared.ready = false;
    shared.pendingOutbound.length = 0;
    busByToken.delete(token);
    supabase.removeChannel(shared.channel);
  };

  return { on, send, close };
}

export type OverlayBus = ReturnType<typeof createOverlayBus>;
