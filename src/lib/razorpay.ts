// Loads the Razorpay Checkout script once and opens the modal.
// https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export function loadRazorpay(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Failed to load Razorpay"));
    document.body.appendChild(s);
  });
}

export interface RazorpayHandlerResponse {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature: string;
}

export async function openRazorpay(opts: {
  key: string;
  name: string;
  description?: string;
  email?: string;
  amount?: number; // smallest unit, for orders
  currency?: string;
  order_id?: string;
  subscription_id?: string;
  onSuccess: (r: RazorpayHandlerResponse) => void;
  onDismiss?: () => void;
}) {
  await loadRazorpay();
  if (!window.Razorpay) throw new Error("Razorpay not available");
  const rzp = new window.Razorpay({
    key: opts.key,
    name: opts.name,
    description: opts.description,
    amount: opts.amount,
    currency: opts.currency,
    order_id: opts.order_id,
    subscription_id: opts.subscription_id,
    prefill: opts.email ? { email: opts.email } : undefined,
    handler: opts.onSuccess,
    modal: { ondismiss: opts.onDismiss },
    theme: { color: "#6366f1" },
  });
  rzp.open();
}