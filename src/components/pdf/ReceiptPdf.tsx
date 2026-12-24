import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import { ensurePdfFontsRegistered } from './fonts';
import { formatINR, classifyBalance } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import type { Business, BusinessSettings, Customer, Payment } from '@/types/database';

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
    paddingBottom: 12,
    marginBottom: 18,
  },
  businessName: { fontSize: 16, fontWeight: 700, color: '#176B50' },
  muted: { fontSize: 9, color: '#55655E', lineHeight: 1.4 },
  title: { fontSize: 14, fontWeight: 700 },
  receiptNo: { fontSize: 11, fontWeight: 700, color: '#176B50', marginTop: 2 },
  card: {
    backgroundColor: '#F4F7F5',
    padding: 14,
    borderRadius: 6,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 0.75,
    borderBottomColor: '#E2E8E5',
  },
  highlightRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
    fontSize: 12,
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

export function ReceiptPdfDocument({
  business,
  settings,
  customer,
  payment,
}: {
  business: Business;
  settings: BusinessSettings;
  customer: Customer;
  payment: Payment;
}) {
  const prev = classifyBalance(payment.previous_balance_paise);
  const closing = classifyBalance(payment.closing_balance_paise);

  return (
    <Document title={`Receipt-${payment.receipt_number}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.businessName}>{business.name}</Text>
            <Text style={styles.muted}>{business.address}</Text>
            <Text style={styles.muted}>Ph: {formatPhoneForDisplay(business.contact_number)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.title}>PAYMENT RECEIPT</Text>
            <Text style={styles.receiptNo}>{payment.receipt_number}</Text>
            <Text style={styles.muted}>{formatBusinessDateTime(payment.received_at, settings.timezone)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={{ fontSize: 8, fontWeight: 700, color: '#65736D', marginBottom: 4 }}>
            RECEIVED FROM
          </Text>
          <Text style={{ fontSize: 12, fontWeight: 700 }}>{customer.name}</Text>
          {customer.shop_name && <Text style={styles.muted}>{customer.shop_name}</Text>}
          <Text style={styles.muted}>Ph: {formatPhoneForDisplay(customer.mobile)}</Text>
        </View>

        <View style={styles.row}>
          <Text>Payment Method</Text>
          <Text style={{ fontWeight: 700 }}>{payment.payment_method.toUpperCase().replace('_', ' ')}</Text>
        </View>
        {payment.reference_number && (
          <View style={styles.row}>
            <Text>Reference Number</Text>
            <Text>{payment.reference_number}</Text>
          </View>
        )}
        <View style={styles.row}>
          <Text>{prev.kind === 'advance' ? 'Previous Advance' : 'Previous Balance'}</Text>
          <Text>{formatINR(prev.amountPaise)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={{ fontWeight: 700 }}>Amount Received</Text>
          <Text style={{ fontWeight: 700, color: '#16A34A' }}>{formatINR(payment.amount_paise)}</Text>
        </View>
        <View style={styles.highlightRow}>
          <Text>{closing.kind === 'advance' ? 'Advance Credit' : 'Remaining Balance'}</Text>
          <Text>{formatINR(closing.amountPaise)}</Text>
        </View>

        {payment.notes && (
          <View style={{ marginTop: 16 }}>
            <Text style={{ fontSize: 8, fontWeight: 700, color: '#65736D' }}>NOTES</Text>
            <Text style={styles.muted}>{payment.notes}</Text>
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text>Digitally generated payment receipt</Text>
          {settings.show_powered_by && <Text>Developed by 6th Civilians Corporation</Text>}
        </View>
      </Page>
    </Document>
  );
}
