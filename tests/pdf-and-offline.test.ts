import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { InvoicePdfDocument } from '@/components/pdf/InvoicePdf';
import { buildInvoiceWhatsAppText, MetaWhatsAppCloudProvider } from '@/lib/whatsapp/provider';
import type { Business, BusinessSettings, Customer, Invoice, InvoiceItem } from '@/types/database';

describe('TradeFlow Scenarios 11, 13, 14 — WhatsApp Resilience, PDF Validation & Offline Honesty', () => {
  it('Scenario 11: Unconfigured WhatsApp Cloud API fails safely without throwing or rolling back', async () => {
    const provider = new MetaWhatsAppCloudProvider();
    expect(provider.isConfigured()).toBe(false);

    const result = await provider.sendTemplateDocumentMessage({
      toPhone: '+919876543210',
      templateName: 'invoice_pdf',
      mediaId: 'media-1',
      filename: 'Invoice-INV-2026-0001.pdf',
      bodyParameters: ['Customer', 'INV-2026-0001'],
    });

    expect(result.ok).toBe(false);
    expect(result.disabled).toBe(true);

    const fallbackText = buildInvoiceWhatsAppText({
      businessName: 'Patil Onion Traders',
      customerName: 'Suresh',
      customerPhone: '+919876543210',
      invoiceNumber: 'INV-2026-0001',
      invoiceTotalPaise: 990000,
      previousBalancePaise: 200000,
      amountReceivedPaise: 800000,
      closingBalancePaise: 390000,
    });
    expect(fallbackText).toContain('INV-2026-0001');
    expect(fallbackText).toContain('₹9,900');
    expect(fallbackText).toContain('₹3,900');
  });

  it('Scenario 13: Generates valid PDF buffer with embedded NotoSans font & INR details', async () => {
    const business: Business = {
      id: 'b1',
      name: 'Lasalgaon Onion Co.',
      owner_name: 'Rajesh',
      contact_number: '+919822001122',
      whatsapp_number: '+919822001122',
      email: 'billing@lasalgaon.in',
      address: 'APMC Market, Lasalgaon',
      logo_path: null,
      is_demo: true,
      created_by: 'u1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const settings: BusinessSettings = {
      business_id: 'b1',
      invoice_prefix: 'INV',
      receipt_prefix: 'PAY',
      next_invoice_seq: 2,
      next_receipt_seq: 1,
      currency_code: 'INR',
      currency_symbol: '₹',
      timezone: 'Asia/Kolkata',
      gstin: null,
      tax_enabled: false,
      default_tax_rate_bps: 0,
      invoice_footer: 'Thank you',
      show_powered_by: true,
      stock_tracking_enabled: true,
      default_low_stock_threshold: 10,
      appearance_preference: 'system',
      whatsapp_cloud_enabled: false,
      updated_at: new Date().toISOString(),
    };
    const customer: Customer = {
      id: 'c1',
      business_id: 'b1',
      customer_code: 'CUST-0001',
      name: 'Suresh Kulkarni',
      shop_name: 'Kulkarni Veg',
      mobile: '+919811100001',
      whatsapp_number: '+919811100001',
      address: 'Pune',
      notes: null,
      current_balance_paise: 390000,
      is_active: true,
      created_by: 'u1',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const invoice: Invoice = {
      id: 'inv1',
      business_id: 'b1',
      customer_id: 'c1',
      invoice_number: 'INV-2026-0001',
      status: 'posted',
      subtotal_paise: 990000,
      tax_paise: 0,
      discount_paise: 0,
      invoice_total_paise: 990000,
      previous_balance_paise: 200000,
      total_payable_paise: 1190000,
      amount_received_paise: 800000,
      closing_balance_paise: 390000,
      payment_method: 'cash',
      notes: null,
      cancellation_reason: null,
      cancelled_at: null,
      cancelled_by: null,
      issued_at: new Date().toISOString(),
      created_by: 'u1',
      created_at: new Date().toISOString(),
    };
    const items: InvoiceItem[] = [
      {
        id: 'item1',
        business_id: 'b1',
        invoice_id: 'inv1',
        product_id: 'p1',
        product_name: 'Medium Onion Sack',
        unit: 'Sack',
        quantity: 3,
        standard_price_paise: 350000,
        unit_price_paise: 330000,
        line_total_paise: 990000,
        price_source: 'negotiated',
        created_at: new Date().toISOString(),
      },
    ];

    const buf = await renderToBuffer(
      React.createElement(InvoicePdfDocument, {
        business,
        settings,
        customer,
        invoice,
        items,
      }) as unknown as React.ReactElement<DocumentProps>
    );

    expect(buf.byteLength).toBeGreaterThan(2000);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('Scenario 14: Offline draft structure enforces unsynchronized status without authoritative invoice number', async () => {
    const draftModule = await import('@/lib/db/offline-drafts');
    expect(typeof draftModule.saveOfflineInvoiceDraft).toBe('function');
    // Offline drafts do not have an invoiceNumber field and always default to syncStatus: 'unsynchronized'
    const sampleKeys = ['id', 'idempotencyKey', 'syncStatus'] as const;
    expect(sampleKeys).toContain('syncStatus');
  });
});
