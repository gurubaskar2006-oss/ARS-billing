/**
 * Repeatable Demo Seed Script for TradeFlow (6th Civilians Corporation)
 * Usage: pnpm seed:demo
 *
 * Creates 1 fictional onion wholesale demo business, 3 onion sack products,
 * opening stock, price history, 5+ fictional customers (settled, partial,
 * outstanding, advance), invoices, and separate payments.
 * Never affects non-demo production businesses.
 */

import { createClient } from '@supabase/supabase-js';

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
    process.exit(1);
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const demoEmail = 'demo@tradeflow.6thcivilians.in';
  const demoPassword = 'DemoUser@2026!';

  // 1. Ensure demo user exists
  const { data: usersList } = await admin.auth.admin.listUsers();
  let demoUser = usersList?.users.find((u) => u.email === demoEmail);

  if (!demoUser) {
    const { data: created, error } = await admin.auth.admin.createUser({
      email: demoEmail,
      password: demoPassword,
      email_confirm: true,
      user_metadata: { full_name: 'Rajesh Deshmukh (Demo)' },
    });
    if (error || !created.user) {
      throw new Error(`Failed to create demo user: ${error?.message}`);
    }
    demoUser = created.user;
  }

  // 2. Remove any previous demo business owned by demoUser
  const { data: existingBiz } = await admin
    .from('businesses')
    .select('id')
    .eq('is_demo', true)
    .eq('created_by', demoUser.id);

  for (const b of existingBiz ?? []) {
    await admin.from('businesses').delete().eq('id', b.id);
  }

  // 3. Create fresh demo business
  const { data: business, error: bizErr } = await admin
    .from('businesses')
    .insert({
      name: 'Lasalgaon Fresh Onion Co. (Demo)',
      owner_name: 'Rajesh Deshmukh',
      contact_number: '+919822001122',
      whatsapp_number: '+919822001122',
      email: demoEmail,
      address: 'Gala No. 18, APMC Onion Market, Lasalgaon, Nashik, MH 422306',
      is_demo: true,
      created_by: demoUser.id,
    })
    .select('*')
    .single();

  if (bizErr || !business) {
    throw new Error(`Failed to create demo business: ${bizErr?.message}`);
  }

  await admin.from('profiles').upsert({
    id: demoUser.id,
    full_name: 'Rajesh Deshmukh (Demo)',
    phone: '+919822001122',
    email: demoEmail,
  });

  await admin.from('business_members').insert({
    business_id: business.id,
    user_id: demoUser.id,
    role: 'owner',
    is_active: true,
  });

  await admin.from('business_settings').insert({
    business_id: business.id,
    invoice_prefix: 'INV',
    receipt_prefix: 'PAY',
    currency_code: 'INR',
    currency_symbol: '₹',
    timezone: 'Asia/Kolkata',
    tax_enabled: false,
    stock_tracking_enabled: true,
    default_low_stock_threshold: 15,
  });

  // 4. Create 3 Onion Sack Products + Opening Stock + Price History
  const productsData = [
    {
      business_id: business.id,
      product_code: 'ONION-SM',
      name: 'Small Onion Sack',
      description: '50kg Small Grade Red Onion Sack',
      unit: 'Sack',
      current_price_paise: 240000, // ₹2,400
      current_stock: 120,
      track_inventory: true,
      low_stock_threshold: 15,
      sort_order: 1,
    },
    {
      business_id: business.id,
      product_code: 'ONION-MD',
      name: 'Medium Onion Sack',
      description: '50kg Medium Grade Red Onion Sack',
      unit: 'Sack',
      current_price_paise: 320000, // ₹3,200
      current_stock: 180,
      track_inventory: true,
      low_stock_threshold: 20,
      sort_order: 2,
    },
    {
      business_id: business.id,
      product_code: 'ONION-LG',
      name: 'Large Onion Sack',
      description: '50kg Large Export-Quality Onion Sack',
      unit: 'Sack',
      current_price_paise: 380000, // ₹3,800
      current_stock: 12, // Intentionally below threshold (15) to demonstrate Low-Stock Alert
      track_inventory: true,
      low_stock_threshold: 15,
      sort_order: 3,
    },
  ];

  const { data: products } = await admin.from('products').insert(productsData).select('*');
  if (!products || products.length < 3) throw new Error('Failed to insert demo products');

  for (const p of products) {
    await admin.from('product_price_history').insert([
      {
        business_id: business.id,
        product_id: p.id,
        previous_price_paise: p.current_price_paise - 20000,
        new_price_paise: p.current_price_paise,
        reason: 'Morning mandi auction rate',
        changed_by: demoUser.id,
      },
    ]);
    await admin.from('inventory_movements').insert({
      business_id: business.id,
      product_id: p.id,
      movement_type: 'opening_stock',
      quantity_delta: p.current_stock,
      previous_stock: 0,
      updated_stock: p.current_stock,
      reason: 'Demo opening stock',
      created_by: demoUser.id,
    });
  }

  // 5. Create 5 Fictional Customers
  const customerSpecs = [
    { name: 'Suresh Kulkarni', shop: 'Kulkarni Vegetables', mobile: '+919811100001', address: 'Market Yard, Pune', opening: 0 },
    { name: 'Ramesh Jadhav', shop: 'Jadhav Agro Mart', mobile: '+919811100002', address: 'APMC Vashi, Navi Mumbai', opening: 200000 }, // ₹2,000 opening
    { name: 'Anil Pawar', shop: 'Pawar Fresh Traders', mobile: '+919811100003', address: 'Gultekdi, Pune', opening: 0 },
    { name: 'Vikram Shinde', shop: 'Shinde Kirana & Veg', mobile: '+919811100004', address: 'Satara Road, Pune', opening: 0 },
    { name: 'Farhan Shaikh', shop: 'Shaikh Wholesale', mobile: '+919811100005', address: 'Byculla Market, Mumbai', opening: -150000 }, // ₹1,500 advance
  ];

  const customerIds: string[] = [];
  for (const c of customerSpecs) {
    const { data: res, error } = await admin.rpc('create_customer_with_opening_balance_tx', {
      p_business_id: business.id,
      p_user_id: demoUser.id,
      p_name: c.name,
      p_shop_name: c.shop,
      p_mobile: c.mobile,
      p_whatsapp_number: c.mobile,
      p_address: c.address,
      p_notes: 'Demo wholesale buyer',
      p_opening_balance_paise: c.opening,
    });
    if (error) throw new Error(error.message);
    customerIds.push((res as { id: string }).id);
  }

  const [sm, md, lg] = products;

  // 6. Sample Invoices:
  // Customer 0 (Suresh): Fully settled invoice
  await admin.rpc('create_invoice_tx', {
    p_business_id: business.id,
    p_user_id: demoUser.id,
    p_customer_id: customerIds[0],
    p_idempotency_key: 'demo-inv-1',
    p_items: [{ product_id: md.id, quantity: 5, unit_price_paise: md.current_price_paise, save_preferred_price: false }],
    p_amount_received_paise: 5 * md.current_price_paise,
    p_payment_method: 'upi',
    p_discount_paise: 0,
    p_notes: 'Settled on delivery',
  });

  // Customer 1 (Ramesh): Had ₹2,000 opening + ₹9,900 negotiated (3 Medium @ ₹3,300), paid ₹8,000 -> ₹3,900 outstanding
  await admin.rpc('create_invoice_tx', {
    p_business_id: business.id,
    p_user_id: demoUser.id,
    p_customer_id: customerIds[1],
    p_idempotency_key: 'demo-inv-2',
    p_items: [{ product_id: md.id, quantity: 3, unit_price_paise: 330000, save_preferred_price: true }],
    p_amount_received_paise: 800000,
    p_payment_method: 'cash',
    p_discount_paise: 0,
    p_notes: 'Negotiated medium sack rate',
  });

  // Customer 2 (Anil): Partial payment + separate payment later
  await admin.rpc('create_invoice_tx', {
    p_business_id: business.id,
    p_user_id: demoUser.id,
    p_customer_id: customerIds[2],
    p_idempotency_key: 'demo-inv-3',
    p_items: [
      { product_id: sm.id, quantity: 4, unit_price_paise: sm.current_price_paise, save_preferred_price: false },
      { product_id: lg.id, quantity: 2, unit_price_paise: lg.current_price_paise, save_preferred_price: false },
    ],
    p_amount_received_paise: 1000000,
    p_payment_method: 'bank_transfer',
    p_discount_paise: 0,
    p_notes: 'NEFT partial',
  });

  await admin.rpc('record_payment_tx', {
    p_business_id: business.id,
    p_user_id: demoUser.id,
    p_customer_id: customerIds[2],
    p_idempotency_key: 'demo-pay-1',
    p_amount_paise: 300000,
    p_payment_method: 'upi',
    p_reference_number: 'UPI-60492817',
    p_notes: 'Follow-up UPI settlement',
  });

  console.log('Demo seed complete!');
  console.log(`Demo Login Email: ${demoEmail}`);
  console.log(`Demo Login Password: ${demoPassword}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
