import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { supabase } from "@/integrations/supabase/client";
import {
  Trophy, Zap, Crown, Users, Gauge, Globe, Sparkles, Check, Play, MessageSquare, Tv, Shield,
} from "lucide-react";

interface Settings {
  site_name: string;
  hero_copy: string;
  price_cents: number;
  currency: string;
  trial_days: number;
}

export default function Landing() {
  const [s, setS] = useState<Settings>({
    site_name: "FlagsBattle",
    hero_copy: "Subscribe to FlagsBattle Pro — Start Earning Today",
    price_cents: 3000,
    currency: "usd",
    trial_days: 1,
  });

  useEffect(() => {
    document.title = `${s.site_name} — Live chat-driven battles for streamers`;
    const meta =
      document.querySelector('meta[name="description"]') ||
      Object.assign(document.createElement("meta"), { name: "description" });
    meta.setAttribute(
      "content",
      `${s.site_name}: subscribe-to-play overlay where chat picks fighters, triggers events, and crowns champions on stream.`,
    );
    document.head.appendChild(meta);
  }, [s.site_name]);

  useEffect(() => {
    (supabase.rpc as any)("get_public_app_settings")
      .then(({ data }: { data?: Settings[] }) => data?.[0] && setS(data[0]));
  }, []);

  const price = `$${(s.price_cents / 100).toFixed(0)}`;

  return (
    <div className="min-h-screen bg-background text-foreground overflow-y-auto">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border/40 bg-background/80 backdrop-blur-xl">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-display text-xl">
            <Trophy className="text-primary" />
            <span className="text-glow-magenta">{s.site_name}</span>
          </Link>
          <nav className="flex items-center gap-3">
            <Link to="/auth" className="text-sm text-muted-foreground hover:text-foreground">
              Login
            </Link>
            <Link to="/auth?mode=signup">
              <Button size="sm" className="bg-gradient-to-r from-primary to-accent">
                Sign Up
              </Button>
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="absolute inset-0 -z-10 opacity-60"
          style={{
            background:
              "radial-gradient(60% 60% at 30% 30%, hsl(var(--accent) / 0.35), transparent 70%), radial-gradient(50% 50% at 70% 70%, hsl(var(--destructive) / 0.35), transparent 70%), linear-gradient(180deg, hsl(270 60% 8%), hsl(240 40% 4%))",
          }}
        />
        <div className="container mx-auto px-4 py-20 md:py-28 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/30 text-primary text-xs font-medium mb-6">
            <Sparkles className="h-3 w-3" />
            Live chat-driven battle overlay for streamers
          </div>
          <h1 className="font-display text-4xl md:text-6xl font-bold mb-6 text-glow-magenta">
            {s.hero_copy}
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8">
            Turn your YouTube, Twitch, or StreamElements chat into a 24/7 battle royale your viewers control.
            Start a {s.trial_days}-day free trial — no credit card required.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link to="/auth?mode=signup">
              <Button size="lg" className="bg-gradient-to-r from-primary to-accent text-primary-foreground shadow-[var(--shadow-neon-magenta)]">
                <Play className="mr-2 h-4 w-4" /> Start {s.trial_days}-Day Free Trial
              </Button>
            </Link>
            <a href="#pricing">
              <Button size="lg" variant="outline">
                See Pricing — {price}/mo
              </Button>
            </a>
          </div>
        </div>

        {/* Screenshot row placeholders */}
        <div className="container mx-auto px-4 pb-16 grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: "RING ARENA", grad: "from-accent/30 to-primary/30" },
            { label: "LIGHTNING STORM", grad: "from-yellow-500/30 to-primary/30" },
            { label: "CHAOS MODE", grad: "from-primary/30 to-destructive/30" },
          ].map((p) => (
            <div
              key={p.label}
              className={`aspect-video rounded-xl border border-border/60 bg-gradient-to-br ${p.grad} relative overflow-hidden`}
            >
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="font-display text-xl text-glow-cyan">{p.label}</span>
              </div>
              <div className="absolute top-2 left-2 px-2 py-1 rounded bg-background/70 text-xs">LIVE</div>
            </div>
          ))}
        </div>
      </section>

      {/* Why transform */}
      <section className="container mx-auto px-4 py-16">
        <h2 className="font-display text-3xl md:text-4xl text-center mb-2">
          Why <span className="text-glow-magenta">{s.site_name}</span> Will Transform Your Channel
        </h2>
        <p className="text-center text-muted-foreground mb-10">Built for streamers who want viewers to stay, chat, and come back.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { icon: Users, title: "Viewer-Driven", desc: "Chat picks fighters, triggers events, and crowns champions in real time." },
            { icon: Zap, title: "Always-On Action", desc: "Auto-restart matches keep the arena alive 24/7 between you streaming." },
            { icon: MessageSquare, title: "Native Chat Integration", desc: "Plug in YouTube, Twitch, or StreamElements with one click." },
            { icon: Crown, title: "Champion System", desc: "Recurring viewers level up with persistent flags, banners and titles." },
            { icon: Tv, title: "OBS-Ready Overlay", desc: "Single browser source URL — drop in and you're streaming." },
            { icon: Shield, title: "No Code, No Setup", desc: "Sign up, copy your overlay link, paste into OBS. Done in 60 seconds." },
          ].map((c) => (
            <Card key={c.title} className="p-6 panel-glass">
              <c.icon className="h-8 w-8 text-primary mb-3" />
              <h3 className="font-display text-lg mb-1">{c.title}</h3>
              <p className="text-sm text-muted-foreground">{c.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Chat integration */}
      <section className="container mx-auto px-4 py-16">
        <div className="grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <h2 className="font-display text-3xl md:text-4xl mb-4">
              Powerful <span className="text-glow-cyan">YouTube Chat</span> Integration
            </h2>
            <p className="text-muted-foreground mb-6">
              Connect your live chat once. {s.site_name} listens for commands, flag emojis, and viewer names —
              instantly spawning fighters, casting power-ups, and triggering chaos events.
            </p>
            <ul className="space-y-3">
              {[
                "Real-time message streaming with sub-second latency",
                "255 supported flag emojis from every region",
                "Custom commands: !boost, !shield, !heal, !flag",
                "Spam protection and per-viewer cooldowns",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm">
                  <Check className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="aspect-square rounded-2xl border border-border bg-gradient-to-br from-primary/20 to-accent/20 panel-glass flex items-center justify-center">
            <Globe className="h-32 w-32 text-primary/60" />
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { v: "255", l: "Flags supported" },
            { v: "∞", l: "Concurrent viewers" },
            { v: "24/7", l: "Match uptime" },
            { v: "800%+", l: "Avg engagement lift" },
          ].map((s) => (
            <Card key={s.l} className="p-6 text-center panel-glass">
              <div className="font-display text-3xl md:text-4xl text-glow-magenta mb-1">{s.v}</div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider">{s.l}</div>
            </Card>
          ))}
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="container mx-auto px-4 py-20">
        <h2 className="font-display text-3xl md:text-4xl text-center mb-2">Simple Pricing</h2>
        <p className="text-center text-muted-foreground mb-10">
          One plan. Everything included. Cancel anytime.
        </p>
        <div className="max-w-md mx-auto">
          <Card className="p-8 panel-glass border-primary/40 shadow-[var(--shadow-neon-magenta)]">
            <div className="text-center mb-6">
              <div className="text-sm uppercase tracking-wider text-primary mb-2">{s.site_name} Pro</div>
              <div className="font-display text-5xl mb-1">{price}<span className="text-lg text-muted-foreground">/mo</span></div>
              <div className="text-xs text-muted-foreground">Includes {s.trial_days}-day free trial</div>
            </div>
            <ul className="space-y-3 mb-6">
              {[
                "Personal OBS overlay URL",
                "YouTube + Twitch + StreamElements chat",
                "All game modes (Ring, Lightning, Chaos)",
                "Manual chat & test mode",
                "Custom themes and audio",
                "Priority support",
              ].map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm">
                  <Check className="h-4 w-4 text-primary mt-0.5" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <Link to="/auth?mode=signup" className="block">
              <Button size="lg" className="w-full bg-gradient-to-r from-primary to-accent">
                Start Free Trial
              </Button>
            </Link>
          </Card>
        </div>
      </section>

      {/* FAQ */}
      <section className="container mx-auto px-4 py-16 max-w-3xl">
        <h2 className="font-display text-3xl text-center mb-8">Frequently Asked Questions</h2>
        <Accordion type="single" collapsible>
          {[
            { q: "How do I install the overlay in OBS?", a: "After signing up, you get a unique URL on your dashboard. In OBS, add a Browser Source and paste it. That's it." },
            { q: "Which chat platforms work?", a: "YouTube Live, Twitch, and StreamElements out of the box. Manual chat mode is also available for testing." },
            { q: "What happens after the trial?", a: `Your overlay shows a "Subscription required" screen. Subscribe at ${price}/mo to keep it live.` },
            { q: "Can I cancel anytime?", a: "Yes — manage your subscription from the dashboard. You keep access until the period ends." },
          ].map((item, i) => (
            <AccordionItem key={i} value={`q${i}`}>
              <AccordionTrigger>{item.q}</AccordionTrigger>
              <AccordionContent>{item.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      {/* Final CTA */}
      <section className="container mx-auto px-4 py-20 text-center">
        <h2 className="font-display text-3xl md:text-5xl mb-4 text-glow-magenta">
          Ready to electrify your stream?
        </h2>
        <p className="text-muted-foreground mb-6">Start your {s.trial_days}-day free trial. No credit card required.</p>
        <Link to="/auth?mode=signup">
          <Button size="lg" className="bg-gradient-to-r from-primary to-accent">
            <Gauge className="mr-2 h-4 w-4" /> Get Started — {price}/mo
          </Button>
        </Link>
      </section>

      <footer className="border-t border-border/40 py-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} {s.site_name}. All rights reserved.
      </footer>
    </div>
  );
}
