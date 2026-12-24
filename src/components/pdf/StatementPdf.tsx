import React from 'react';
import { Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import { ensurePdfFontsRegistered } from './fonts';
import { formatINR, classifyBalance } from '@/lib/financial/money';
import { formatBusinessDateTime } from '@/lib/financial/date';
import { formatPhoneForDisplay } from '@/lib/financial/phone';
import type { Business, BusinessSettings, Customer, CustomerLedgerEntry } from '@/types/database';

ensurePdfFontsRegistered();

const styles = StyleSheet.create({
  page: {
    fontFamily: 'NotoSans',
    fontSize: 9.5,
    padding: 32,
    color: '#14231D',
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1.5,
    borderBottomColor: '#176B50',
    paddingBottom: 10,
    marginBottom: 14,
  },
  businessName: { fontSize: 15, fontWeight: 700, color: '#176B50' },
  muted: { fontSize: 8.5, color: '#55655E' },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#176B50',
    color: '#FFFFFF',
    paddingVertical: 6,
    paddingHorizontal: 6,
    fontSize: 8.5,
    fontWeight: 700,
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 0.75,
    borderBottomColor: '#E2E8E5',
    paddingVertical: 6,
    paddingHorizontal: 6,
    fontSize: 8.5,
  },
  colDate: { flex: 1.4 },
  colDesc: { flex: 2.6 },
  colAmt: { flex: 1, textAlign: 'right' },
});

export function StatementPdfDocument({
  business,
  settings,
  customer,
  ledger,
}: {
  business: Business;
  settings: BusinessSettings;
  customer: Customer;
  ledger: CustomerLedgerEntry[];
}) {
  const current = classifyBalance(customer.current_balance_paise);

  return (
    <Document title={`Statement-${customer.customer_code}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.businessName}>{business.name}</Text>
            <Text style={styles.muted}>{business.address}</Text>
            <Text style={styles.muted}>Ph: {formatPhoneForDisplay(business.contact_number)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 13, fontWeight: 700 }}>ACCOUNT STATEMENT</Text>
            <Text style={styles.muted}>{customer.name} ({customer.customer_code})</Text>
            <Text style={{ fontSize: 10, fontWeight: 700, color: '#176B50', marginTop: 2 }}>
              Current: {current.formatted}
            </Text>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDate}>Date</Text>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colAmt}>Debit</Text>
          <Text style={styles.colAmt}>Credit</Text>
          <Text style={styles.colAmt}>Balance</Text>
        </View>

        {ledger.map((entry) => (
          <View key={entry.id} style={styles.row} wrap={false}>
            <Text style={styles.colDate}>{formatBusinessDateTime(entry.created_at, settings.timezone)}</Text>
            <Text style={styles.colDesc}>{entry.description}</Text>
            <Text style={styles.colAmt}>{entry.debit_paise > 0 ? formatINR(entry.debit_paise) : '-'}</Text>
            <Text style={styles.colAmt}>{entry.credit_paise > 0 ? formatINR(entry.credit_paise) : '-'}</Text>
            <Text style={styles.colAmt}>{classifyBalance(entry.balance_after_paise).formatted}</Text>
          </View>
        ))}
      </Page>
    </Document>
  );
}
