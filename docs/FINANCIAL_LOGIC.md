# TradeFlow — Financial Logic & Accounting Rules

## 1. Monetary Representation

- **Zero Floating-Point Arithmetic:** All monetary values are stored in PostgreSQL as `BIGINT` representing **paise** (1 INR = 100 paise) or `NUMERIC(14, 2)` converted to integer paise in TypeScript (`paise: number`, safe up to `Number.MAX_SAFE_INTEGER` ≈ ₹90 trillion).
- **Server Authority:** Client-side calculations are **previews only**. Every invoice, payment, and adjustment is recalculated and validated inside PostgreSQL transactional functions (`create_invoice_tx`, `record_payment_tx`, `cancel_invoice_tx`).

---

## 2. Core Billing Formula

For a new invoice on customer $C$:

1. $\text{Previous Balance}$ (`previous_balance_paise`) = Customer's authoritative balance from `customer_ledger` immediately prior to this transaction (locked via `SELECT ... FOR UPDATE` on the customer row).
   - Positive = customer owes the business (Receivable).
   - Zero = settled.
   - Negative = customer has Advance Credit.
2. $\text{Line Item Total}$ = $\text{quantity} \times \text{unit\_price\_paise}$ (where `unit_price_paise` is the negotiated or standard price at time of sale).
3. $\text{Current Purchase Total}$ (`subtotal_paise`) = $\sum \text{Line Item Total}$.
4. $\text{Tax / Charges}$ (`tax_paise`) = 0 by default unless GST/tax is explicitly configured and enabled in `business_settings`.
5. $\text{Invoice Discount}$ (`discount_paise`) = optional invoice-level discount $\ge 0$.
6. $\text{Net Invoice Amount}$ (`invoice_total_paise`) = $\text{subtotal\_paise} + \text{tax\_paise} - \text{discount\_paise}$.
7. $\text{Total Payable}$ (`total_payable_paise`) = $\text{previous\_balance\_paise} + \text{invoice\_total\_paise}$.
8. $\text{Closing Balance}$ (`closing_balance_paise`) = $\text{total\_payable\_paise} - \text{amount\_received\_paise}$.

### Interpretation of Closing Balance
- `closing_balance_paise > 0`: Customer owes `closing_balance_paise` (**Outstanding / Receivable**).
- `closing_balance_paise === 0`: Account is **Settled**.
- `closing_balance_paise < 0`: Customer has `Math.abs(closing_balance_paise)` as **Advance Credit** (never displayed as "negative outstanding").

---

## 3. Append-Only Customer Ledger (`customer_ledger`)

Every financial event appends immutable rows:
- `opening_balance`: Initial confirmed balance (debit if > 0, credit if advance < 0).
- `invoice_debit`: Debit = `invoice_total_paise` (only the **new** purchase + tax - discount, NEVER the previous outstanding).
- `payment_credit`: Credit = `amount_received_paise` (recorded when payment > 0 at billing or standalone payment).
- `invoice_reversal`: Credit = `invoice_total_paise` (on authorized invoice cancellation); plus `debit_adjustment` / `refund` if reversing an associated payment.
- `credit_note` / `debit_adjustment` / `authorized_correction`: Explicit adjustments with reason and actor.

**Invariant:**
$$\text{Customer Balance} = \sum (\text{debit\_paise} - \text{credit\_paise})$$

---

## 4. Historical Integrity & Concurrency

- Posted invoices store `previous_balance_paise` and `closing_balance_paise` snapshots. Subsequent payments update the customer's live ledger balance without mutating historical invoices.
- Product price changes insert a row in `product_price_history` and update `products.current_price_paise`; historical `invoice_items.unit_price_paise` remain untouched.
- **Concurrency:** `create_invoice_tx`, `record_payment_tx`, and `cancel_invoice_tx` acquire a row-level lock on `customers(id)` (and `products(id)` when stock tracking is enabled) and check `idempotency_keys(business_id, key)` inside the same PostgreSQL transaction.
