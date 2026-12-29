import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import { ensurePdfFontsRegistered } from './fonts';
import { formatINR, classifyBalance } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import type { Business, BusinessSettings, Customer, Invoice, InvoiceItem } from '@/types/database';

ensurePdfFontsRegistered();

const styles = StyleSheet.create({
  page: {
    fontFamily: 'NotoSans',
    fontSize: 10,
    padding: 32,
    color: '#14231D',
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1.5,
    borderBottomColor: '#176B50',
    paddingBottom: 14,
    marginBottom: 16,
  },
  businessName: { fontSize: 16, fontWeight: 700, color: '#176B50', marginBottom: 4 },
  muted: { fontSize: 9, color: '#55655E', lineHeight: 1.4 },
  docTitleBox: { alignItems: 'flex-end' },
  docTitle: { fontSize: 15, fontWeight: 700, color: '#14231D' },
  docNumber: { fontSize: 11, fontWeight: 700, color: '#176B50', marginTop: 2 },
  cancelledBadge: {
    marginTop: 4,
    backgroundColor: '#FEE2E2',
    color: '#DC2626',
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 8,
    fontWeight: 700,
    borderRadius: 4,
  },
  section: { marginBottom: 14 },
  sectionTitle: {
    fontSize: 8,
    fontWeight: 700,
    textTransform: 'uppercase',
    color: '#65736D',
    marginBottom: 4,
  },
  customerBox: {
    backgroundColor: '#F4F7F5',
    padding: 10,
    borderRadius: 6,
  },
  customerName: { fontSize: 11, fontWeight: 700, marginBottom: 2 },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#176B50',
    color: '#FFFFFF',
    paddingVertical: 7,
    paddingHorizontal: 8,
    fontSize: 9,
    fontWeight: 700,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.75,
    borderBottomColor: '#E2E8E5',
    paddingVertical: 8,
    paddingHorizontal: 8,
    fontSize: 9.5,
  },
  colItem: { flex: 3 },
  colQty: { flex: 1, textAlign: 'right' },
  colRate: { flex: 1.4, textAlign: 'right' },
  colTotal: { flex: 1.5, textAlign: 'right' },
  summaryWrapper: {
    marginTop: 14,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  summaryBox: {
    width: '58%',
    borderWidth: 1,
    borderColor: '#D6E0DC',
    borderRadius: 6,
    padding: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
    fontSize: 9.5,
  },
  summaryDivider: {
    borderTopWidth: 1,
    borderTopColor: '#D6E0DC',
    marginVertical: 5,
  },
  summaryTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: 700,
    color: '#176B50',
  },
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 32,
    right: 32,
    borderTopWidth: 0.75,
    borderTopColor: '#E2E8E5',
    paddingTop: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 8,
    color: '#65736D',
  },
});

export interface InvoicePdfProps {
  business: Business;
  settings: BusinessSettings;
  customer: Customer;
  invoice: Invoice;
  items: InvoiceItem[];
}

export function InvoicePdfDocument({ business, settings, customer, invoice, items }: InvoicePdfProps) {
  const prev = classifyBalance(invoice.previous_balance_paise);
  const closing = classifyBalance(invoice.closing_balance_paise);

  return (
    <Document title={`Invoice-${invoice.invoice_number}`}>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={{ maxWidth: '60%' }}>
            <Text style={styles.businessName}>{business.name}</Text>
            <Text style={styles.muted}>{business.address}</Text>
            <Text style={styles.muted}>
              Ph: {formatPhoneForDisplay(business.contact_number)}
              {business.email ? ` · ${business.email}` : ''}
            </Text>
            {settings.tax_enabled && settings.gstin && (
              <Text style={styles.muted}>GSTIN: {settings.gstin}</Text>
            )}
          </View>
          <View style={styles.docTitleBox}>
            <Text style={styles.docTitle}>INVOICE</Text>
            <Text style={styles.docNumber}>{invoice.invoice_number}</Text>
            <Text style={styles.muted}>{formatBusinessDateTime(invoice.issued_at, settings.timezone)}</Text>
            {invoice.status === 'cancelled' && <Text style={styles.cancelledBadge}>CANCELLED</Text>}
          </View>
        </View>

        {/* Customer Info */}
        <View style={[styles.section, styles.customerBox]}>
          <Text style={styles.sectionTitle}>Bill To</Text>
          <Text style={styles.customerName}>{customer.name}</Text>
          {customer.shop_name && <Text style={styles.muted}>{customer.shop_name}</Text>}
          <Text style={styles.muted}>Ph: {formatPhoneForDisplay(customer.mobile)}</Text>
          {customer.address && <Text style={styles.muted}>{customer.address}</Text>}
        </View>

        {/* Items Table */}
        <View style={styles.section}>
          <View style={styles.tableHeader}>
            <Text style={styles.colItem}>Product Description</Text>
            <Text style={styles.colQty}>Qty</Text>
            <Text style={styles.colRate}>Rate</Text>
            <Text style={styles.colTotal}>Amount</Text>
          </View>
          {items.map((item) => (
            <View key={item.id} style={styles.tableRow} wrap={false}>
              <View style={styles.colItem}>
                <Text style={{ fontWeight: 700 }}>{item.product_name}</Text>
                {item.price_source !== 'standard' && (
                  <Text style={{ fontSize: 8, color: '#65736D' }}>
                    Standard rate: {formatINR(item.standard_price_paise)}/{item.unit}
                  </Text>
                )}
              </View>
              <Text style={styles.colQty}>
                {item.quantity} {item.unit}
              </Text>
              <Text style={styles.colRate}>{formatINR(item.unit_price_paise)}</Text>
              <Text style={styles.colTotal}>{formatINR(item.line_total_paise)}</Text>
            </View>
          ))}
        </View>

        {/* Financial Summary */}
        <View style={styles.summaryWrapper} wrap={false}>
          <View style={styles.summaryBox}>
            <View style={styles.summaryRow}>
              <Text>{(invoice.total_weighing_charge_paise ?? 0) > 0 ? 'Onion Purchase' : 'Current Purchase'}</Text>
              <Text>{formatINR(invoice.subtotal_paise)}</Text>
            </View>
            {(invoice.total_weighing_charge_paise ?? 0) > 0 && (
              <View style={styles.summaryRow}>
                <Text>Weighing Charge</Text>
                <Text>{formatINR(invoice.total_weighing_charge_paise ?? 0)}</Text>
              </View>
            )}
            {invoice.discount_paise > 0 && (
              <View style={styles.summaryRow}>
                <Text>Discount</Text>
                <Text>-{formatINR(invoice.discount_paise)}</Text>
              </View>
            )}
            {invoice.tax_paise > 0 && (
              <View style={styles.summaryRow}>
                <Text>Tax</Text>
                <Text>{formatINR(invoice.tax_paise)}</Text>
              </View>
            )}
            <View style={styles.summaryRow}>
              <Text>{prev.kind === 'advance' ? 'Previous Advance Credit' : 'Previous Outstanding'}</Text>
              <Text>
                {prev.kind === 'advance' ? `-${formatINR(prev.amountPaise)}` : formatINR(prev.amountPaise)}
              </Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryRow}>
              <Text style={{ fontWeight: 700 }}>Total Payable</Text>
              <Text style={{ fontWeight: 700 }}>{formatINR(invoice.total_payable_paise)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text>
                Payment Received{invoice.payment_method ? ` (${invoice.payment_method.toUpperCase()})` : ''}
              </Text>
              <Text style={{ color: '#16A34A', fontWeight: 700 }}>
                {formatINR(invoice.amount_received_paise)}
              </Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryTotal}>
              <Text>{closing.kind === 'advance' ? 'Advance Credit' : 'Remaining Outstanding'}</Text>
              <Text>
                {closing.kind === 'advance'
                  ? formatINR(closing.amountPaise)
                  : formatINR(closing.amountPaise)}
              </Text>
            </View>
          </View>
        </View>

        {invoice.notes && (
          <View style={{ marginTop: 14 }}>
            <Text style={styles.sectionTitle}>Notes</Text>
            <Text style={styles.muted}>{invoice.notes}</Text>
          </View>
        )}

        {/* Footer */}
        <View style={styles.footer} fixed>
          <Text>
            Digitally generated invoice · {settings.invoice_footer || 'Thank you for your business.'}
          </Text>
          {settings.show_powered_by && <Text>Developed by 6th Civilians Corporation</Text>}
        </View>
      </Page>
    </Document>
  );
}
