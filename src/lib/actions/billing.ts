'use server';

import { getServiceClient } from '@/lib/supabase/service';
import { getSessionUser } from '@/lib/auth/session';
import { stripe, PLANS, type PlanKey } from '@/lib/stripe';

const getSupabase = getServiceClient;

export interface CheckoutResult {
  url: string | null;
  error?: string;
}

export async function createCheckoutSession(plan: PlanKey): Promise<CheckoutResult> {
  try {
    const user = await getSessionUser();
    if (!user) return { url: null, error: 'Not authenticated.' };

    const supabase = getSupabase();
    const { data: member } = await supabase
      .from('agency_members')
      .select('agency_id, role')
      .eq('user_id', user.id)
      .eq('role', 'owner')
      .limit(1)
      .maybeSingle();
    if (!member) return { url: null, error: 'Only agency owners can manage billing.' };

    const { data: agency } = await supabase
      .from('agencies')
      .select('id, name, owner_email, stripe_customer_id')
      .eq('id', member.agency_id)
      .single();
    if (!agency) return { url: null, error: 'Agency not found.' };

    // Create or reuse Stripe customer
    let customerId = agency.stripe_customer_id as string | null;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: agency.owner_email,
        name: agency.name,
        metadata: { agency_id: agency.id },
      });
      customerId = customer.id;
      await supabase.from('agencies').update({ stripe_customer_id: customerId }).eq('id', agency.id);
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      line_items: [{ price: PLANS[plan].priceId, quantity: 1 }],
      mode: 'subscription',
      success_url: `${appUrl}/es/agency/billing?success=1`,
      cancel_url: `${appUrl}/es/agency/billing?canceled=1`,
      metadata: { agency_id: agency.id, plan },
      subscription_data: { metadata: { agency_id: agency.id, plan } },
    });

    return { url: session.url };
  } catch (err) {
    console.error('[createCheckoutSession]', err instanceof Error ? err.message : err);
    return { url: null, error: 'Could not start checkout. Please try again.' };
  }
}

export async function createBillingPortalSession(): Promise<CheckoutResult> {
  try {
    const user = await getSessionUser();
    if (!user) return { url: null, error: 'Not authenticated.' };

    const supabase = getSupabase();
    const { data: member } = await supabase
      .from('agency_members')
      .select('agency_id, role')
      .eq('user_id', user.id)
      .eq('role', 'owner')
      .limit(1)
      .maybeSingle();
    if (!member) return { url: null, error: 'Only agency owners can manage billing.' };

    const { data: agency } = await supabase
      .from('agencies')
      .select('stripe_customer_id')
      .eq('id', member.agency_id)
      .single();

    const customerId = agency?.stripe_customer_id as string | null;
    if (!customerId) return { url: null, error: 'No billing account found. Subscribe first.' };

    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${appUrl}/es/agency/billing`,
    });

    return { url: portal.url };
  } catch (err) {
    console.error('[createBillingPortalSession]', err instanceof Error ? err.message : err);
    return { url: null, error: 'Could not open the billing portal. Please try again.' };
  }
}
