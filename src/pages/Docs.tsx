const endpoints = [
  {
    method: "GET",
    path: "/health",
    auth: "None",
    headers: [{ name: "Accept", value: "application/json" }],
    body: null,
    response: { ok: true },
  },
  {
    method: "POST",
    path: "/functions/v1/paypal-checkout",
    auth: "Required",
    headers: [
      { name: "authorization", value: "Bearer <user-access-token>" },
      { name: "content-type", value: "application/json" },
    ],
    body: {},
    response: { url: "https://www.paypal.com/checkoutnow?...", subscription_id: "I-XXXXXXXXXXXX" },
  },
  {
    method: "POST",
    path: "/functions/v1/paypal-capture",
    auth: "Required",
    headers: [
      { name: "authorization", value: "Bearer <user-access-token>" },
      { name: "content-type", value: "application/json" },
    ],
    body: { subscription_id: "I-XXXXXXXXXXXX" },
    response: { status: "ACTIVE", active: true },
  },
  {
    method: "POST",
    path: "/functions/v1/overlay-resolve",
    auth: "None",
    headers: [{ name: "content-type", value: "application/json" }],
    body: { token: "overlay-token-from-profile" },
    response: {
      found: true,
      user_id: "user-uuid",
      has_access: true,
      status: "active",
      trial_ends_at: "2026-04-25T12:30:00.000Z",
    },
  },
  {
    method: "POST",
    path: "/functions/v1/install",
    auth: "Setup token required, only before installation",
    headers: [
      { name: "content-type", value: "application/json" },
      { name: "x-install-secret", value: "<one-time-setup-token>" },
    ],
    body: {
      email: "admin@example.com",
      password: "minimum8chars",
      site_name: "FlagsBattle",
      price_cents: 3000,
      trial_days: 1,
      trial_minutes: 30,
      setup_token: "<one-time-setup-token>",
    },
    response: { ok: true, user_id: "new-admin-user-uuid" },
  },
];

function JsonBlock({ value }: { value: unknown }) {
  if (value === null) {
    return <p className="text-sm text-muted-foreground">No request body required.</p>;
  }

  return (
    <pre className="overflow-x-auto rounded-md border border-border bg-muted p-4 text-sm text-foreground">
      <code>{JSON.stringify(value, null, 2)}</code>
    </pre>
  );
}

export default function Docs() {
  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="space-y-3">
          <p className="font-display text-sm uppercase tracking-widest text-primary">Node / Express export</p>
          <h1 className="font-display text-3xl font-bold sm:text-4xl">API Docs</h1>
          <p className="max-w-3xl text-muted-foreground">
            Express endpoints exposed by the standalone Node server. Protected routes require the signed-in user's bearer token.
          </p>
        </header>

        <section className="space-y-5">
          {endpoints.map((endpoint) => (
            <article key={`${endpoint.method}-${endpoint.path}`} className="rounded-lg border border-border bg-card p-5 text-card-foreground shadow-panel">
              <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-md bg-primary px-2.5 py-1 font-display text-xs font-bold text-primary-foreground">
                    {endpoint.method}
                  </span>
                  <code className="break-all font-mono text-sm text-foreground sm:text-base">{endpoint.path}</code>
                </div>
                <span className="text-sm text-muted-foreground">Authorization: {endpoint.auth}</span>
              </div>

              <div className="grid gap-5 pt-5 lg:grid-cols-2">
                <div className="space-y-3">
                  <h2 className="font-display text-lg font-semibold">Required headers</h2>
                  <div className="overflow-hidden rounded-md border border-border">
                    {endpoint.headers.map((header) => (
                      <div key={header.name} className="grid grid-cols-[9rem_1fr] border-b border-border last:border-b-0">
                        <code className="bg-muted px-3 py-2 text-sm text-muted-foreground">{header.name}</code>
                        <code className="px-3 py-2 text-sm text-foreground">{header.value}</code>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <h2 className="font-display text-lg font-semibold">Example request body</h2>
                  <JsonBlock value={endpoint.body} />
                </div>
              </div>

              <div className="mt-5 space-y-3">
                <h2 className="font-display text-lg font-semibold">Example response</h2>
                <JsonBlock value={endpoint.response} />
              </div>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
