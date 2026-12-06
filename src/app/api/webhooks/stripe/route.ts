import { NextRequest, NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import { stripe, PLANS, type PlanKey } from '@/lib/stripe';
import type Stripe from 'stripe';

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function updateAgencySubscription(
  agencyId: string,
  subscription: Stripe.Subscription
) {
  const supabase = getSupabase();
  const plan = (subscription.metadata?.plan as PlanKey) ?? 'starter';
  const jobsLimit = PLANS[plan]?.jobsLimit ?? 10;

  await supabase.from('agencies').update({
    stripe_subscription_id: subscription.id,
    subscription_status: subscription.status,
    plan,
    active_jobs_limit: jobsLimit,
    current_period_end: new Date((subscription as unknown as { current_period_end: number }).current_period_end * 1000).toISOString(),
  }).eq('id', agencyId);
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const headersList = await headers();
  const sig = headersList.get('stripe-signature');
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!sig || !webhookSecret) {
    return NextResponse.json({ error: 'Missing signature or secret' }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    return NextResponse.json({ error: `Webhook error: ${err}` }, { status: 400 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const agencyId = session.metadata?.agency_id;
        if (!agencyId || !session.subscription) break;

        const subscription = await stripe.subscriptions.retrieve(session.subscription as string);
        await updateAgencySubscription(agencyId, subscription);
        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const agencyId = subscription.metadata?.agency_id;
        if (!agencyId) break;
        await updateAgencySubscription(agencyId, subscription);
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const agencyId = subscription.metadata?.agency_id;
        if (!agencyId) break;

        const supabase = getSupabase();
        await supabase.from('agencies').update({
          subscription_status: 'canceled',
          plan: 'trial',
          active_jobs_limit: 5,
          stripe_subscription_id: null,
          current_period_end: null,
        }).eq('id', agencyId);
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = invoice.customer as string;
        const supabase = getSupabase();
        await supabase.from('agencies').update({ subscription_status: 'past_due' })
          .eq('stripe_customer_id', customerId);
        break;
      }
    }
  } catch (err) {
    console.error('[stripe-webhook] handler error:', err);
    return NextResponse.json({ error: 'Handler failed' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
