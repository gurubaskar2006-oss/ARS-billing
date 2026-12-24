# TradeFlow — Testing Strategy

## 1. Automated Test Suites

### Unit & Integration Tests (`Vitest`)
Run with:
```bash
pnpm test
```
Covers all 15 mandatory scenarios:
1. Fully paid purchase (`0 + 10000 - 10000 = 0`)
2. Partial payment (`0 + 10000 - 8000 = 2000`)
3. Carry-forward balance (`2000 + 6000 - 5000 = 3000`)
4. Separate payment (`3000 - 1500 = 1500`)
5. Advance payment (`0 + 5000 - 6000 = -1000` -> Advance ₹1,000)
6. Customer-specific negotiated pricing (standard price preserved)
7. Historical price integrity (updating standard price does not alter past invoices)
8. Inventory integrity (50 sacks - 3 sacks = 47 sacks)
9. Duplicate submission idempotency key protection
10. Concurrent transaction consistency
11. WhatsApp delivery failure resilience (invoice remains saved)
12. Unauthorized cross-business access denial
13. PDF validation (valid PDF header, rupee symbol font embedding, transaction content)
14. Offline draft isolation (Dexie draft marked unsynchronized, no authoritative invoice number)
15. Invoice cancellation (financial & inventory reversals + audit trail preservation)

### End-to-End & Visual Verification (`Playwright`)
Run with:
```bash
pnpm test:e2e
```
Verifies Desktop (1440px), Laptop (1280px), Tablet (768px), Mobile (390px), Light & Dark themes, and interactive workflows.
