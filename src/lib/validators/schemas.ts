import { z } from 'zod';
import { tryNormalizeIndianPhone } from '@/lib/financial/phone';

const phoneSchema = z
  .string()
  .trim()
  .min(10, 'Enter a valid 10-digit mobile number')
  .refine((val) => tryNormalizeIndianPhone(val) !== null, {
    message: 'Enter a valid Indian mobile number (10 digits starting with 6-9)',
  });

const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .or(z.literal(''))
  .refine((val) => !val || tryNormalizeIndianPhone(val) !== null, {
    message: 'Enter a valid 10-digit Indian mobile number (or leave blank)',
  });

export const onboardingSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required').max(120),
  ownerName: z.string().trim().min(2, 'Owner name is required').max(100),
  contactNumber: phoneSchema,
  whatsappNumber: phoneSchema,
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  address: z.string().trim().min(5, 'Business address is required').max(300),
  invoicePrefix: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Z0-9-]+$/i, 'Use letters, numbers, or hyphens only')
    .default('INV'),
  receiptPrefix: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .regex(/^[A-Z0-9-]+$/i, 'Use letters, numbers, or hyphens only')
    .default('PAY'),
  gstin: z
    .string()
    .trim()
    .max(15)
    .optional()
    .or(z.literal('')),
  taxEnabled: z.boolean().default(false),
  defaultTaxRateBps: z.number().int().min(0).max(5000).default(0),
});

export const customerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name is required').max(120),
  shopName: z.string().trim().max(120).optional().or(z.literal('')),
  mobile: phoneSchema.optional().or(z.literal('')),
  whatsappNumber: phoneSchema.optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  openingBalanceRupees: z.string().trim().optional().or(z.literal('')),
  openingBalanceType: z.enum(['outstanding', 'advance']).default('outstanding'),
});

export const productSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required').max(120),
  tamilName: z.string().trim().max(160).optional().or(z.literal('')),
  category: z
    .enum(['onions', 'vegetables', 'leafy_vegetables', 'chinese_exotic', 'fruits', 'other'])
    .optional()
    .default('onions'),
  aliases: z.array(z.string().trim().max(60)).optional().default([]),
  tamilVerified: z.boolean().optional().default(true),
  billingModule: z.enum(['onion', 'function', 'both']).optional().default('both'),
  productCode: z.string().trim().min(2, 'Product code is required').max(30),
  description: z.string().trim().max(300).optional().or(z.literal('')),
  unit: z.string().trim().min(1).max(30).default('Sack'),
  priceRupees: z.string().trim().optional().default('0'),
  currentStock: z.number().int().min(0).default(0),
  trackInventory: z.boolean().default(true),
  lowStockThreshold: z.number().int().min(0).default(10),
});

export const createInvoiceSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  idempotencyKey: z.string().min(8).max(120),
  billType: z.enum(['onion', 'function']).optional().default('onion'),
  eventType: z
    .enum(['marriage', 'reception', 'catering', 'birthday', 'religious', 'corporate', 'other'])
    .nullable()
    .optional(),
  functionName: z.string().trim().max(160).optional().or(z.literal('')),
  functionDate: z.string().trim().max(20).optional().or(z.literal('')),
  deliveryDate: z.string().trim().max(20).optional().or(z.literal('')),
  deliveryLocation: z.string().trim().max(300).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().positive('Weight/Quantity must be greater than 0'),
        quantityMilli: z.number().int().positive().optional(),
        bagCount: z.number().int().positive().optional(),
        bagWeightsKg: z.array(z.number().positive()).optional(),
        pricingBasis: z.enum(['per_kg', 'per_unit']).optional(),
        unit: z.string().trim().min(1).max(30).optional(),
        unitPricePaise: z.number().int().positive('Selling rate must be greater than ₹0'),
        savePreferredPrice: z.boolean().optional().default(false),
      })
    )
    .min(1, 'Add at least one item to the bill'),
  amountReceivedPaise: z.number().int().nonnegative().default(0),
  weighingChargePaise: z.number().int().nonnegative('Weighing charge cannot be negative').optional().default(0),
  weighingChargePerSackPaise: z.number().int().nonnegative('Weighing charge cannot be negative').optional().default(0),
  paymentMethod: z.enum(['cash', 'upi', 'bank_transfer', 'other']).nullable().optional(),
  discountPaise: z.number().int().nonnegative().default(0),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const recordPaymentSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  idempotencyKey: z.string().min(8).max(120),
  amountPaise: z.number().int().positive('Payment amount must be greater than ₹0'),
  paymentMethod: z.enum(['cash', 'upi', 'bank_transfer', 'other']),
  referenceNumber: z.string().trim().max(100).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const cancelInvoiceSchema = z.object({
  invoiceId: z.string().uuid(),
  reason: z.string().trim().min(3, 'Please provide a cancellation reason').max(300),
});

export const updateSettingsSchema = z.object({
  businessName: z.string().trim().min(2, 'Business name is required').max(120),
  ownerName: z.string().trim().min(2, 'Owner name is required').max(100),
  contactNumber: phoneSchema,
  whatsappNumber: phoneSchema,
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  address: z.string().trim().min(5, 'Business address is required').max(300),
  shopNumber: z.string().trim().max(40).optional().or(z.literal('')),
  businessDescription: z.string().trim().max(160).optional().or(z.literal('')),
  secondaryContact: z.string().trim().max(25).optional().or(z.literal('')),
  gpayNumber: z.string().trim().max(25).optional().or(z.literal('')),
  invoicePrefix: z.string().trim().min(1).max(12).regex(/^[A-Z0-9-]+$/i),
  onionInvoicePrefix: z.string().trim().min(1).max(12).regex(/^[A-Z0-9-]+$/i).optional().default('ON'),
  functionInvoicePrefix: z.string().trim().min(1).max(12).regex(/^[A-Z0-9-]+$/i).optional().default('FN'),
  defaultBillLayout: z.enum(['compact', 'full_catalogue']).optional().default('full_catalogue'),
  receiptPrefix: z.string().trim().min(1).max(12).regex(/^[A-Z0-9-]+$/i),
  invoiceFooter: z.string().trim().max(300).optional().or(z.literal('')),
  showPoweredBy: z.boolean().default(true),
  stockTrackingEnabled: z.boolean().default(true),
  defaultLowStockThreshold: z.number().int().min(0).default(10),
  gstin: z.string().trim().max(15).optional().or(z.literal('')),
  taxEnabled: z.boolean().default(false),
  defaultTaxRateBps: z.number().int().min(0).max(5000).default(0),
});

export const adjustInventorySchema = z
  .object({
    productId: z.string().uuid('Select a valid product'),
    movementType: z.enum([
      'stock_received',
      'damaged_stock',
      'spoiled_stock',
      'manual_adjustment',
      'opening_stock',
      'reconciliation',
    ]),
    quantity: z.number().optional(),
    weightMilli: z.number().int().optional(),
    mode: z.enum(['delta', 'set_balance']).optional().default('delta'),
    bagCount: z.number().int().positive().nullable().optional(),
    occurredAt: z.string().optional(),
    reason: z.string().trim().max(300).optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    const val = typeof data.weightMilli === 'number' ? data.weightMilli : data.quantity;
    if (typeof val !== 'number' || Number.isNaN(val)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid weight in kilograms' });
      return;
    }
    const isSetMode = data.movementType === 'reconciliation' || data.mode === 'set_balance';
    if (isSetMode && val < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Physical stock weight cannot be negative' });
    } else if (!isSetMode && val === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Quantity cannot be zero' });
    }
  });

export const updateProductPricesSchema = z.object({
  updates: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid product ID'),
        priceRupees: z.string().trim().min(1, 'Selling price is required'),
        reason: z.string().trim().max(200).optional(),
      })
    )
    .min(1, 'No price updates provided'),
  defaultReason: z.string().trim().max(200).optional(),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(120),
  businessName: z.string().trim().max(120).optional().or(z.literal('')),
  mobile: optionalPhoneSchema,
  whatsappNumber: optionalPhoneSchema,
  address: z.string().trim().max(300).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  openingBalanceRupees: z.string().trim().optional().or(z.literal('')),
  openingBalanceType: z.enum(['payable', 'advance']).optional().default('payable'),
  openingBalanceDate: z.string().trim().optional().or(z.literal('')),
});

export const updateSupplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(120).optional(),
  businessName: z.string().trim().max(120).optional().or(z.literal('')),
  mobile: optionalPhoneSchema,
  whatsappNumber: optionalPhoneSchema,
  address: z.string().trim().max(300).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean().optional(),
});

export const supplierSupplySchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  idempotencyKey: z.string().min(8).max(120),
  supplyDate: z.string().trim().min(8).max(20),
  lotNumber: z.string().trim().max(60).optional().or(z.literal('')),
  purchaseAmountPaise: z.number().int().nonnegative('Purchase amount cannot be negative'),
  amountPaidPaise: z.number().int().nonnegative('Amount paid cannot be negative').default(0),
  paymentMethod: z.enum(['cash', 'upi', 'bank_transfer', 'other']).nullable().optional(),
  sackQuantity: z.number().int().positive().nullable().optional(),
  weightMilli: z.number().int().positive().nullable().optional(),
  ratePerKgPaise: z.number().int().positive().nullable().optional(),
  addToInventory: z.boolean().optional().default(false),
  productId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const supplierPaymentSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  idempotencyKey: z.string().min(8).max(120),
  paymentDate: z.string().trim().min(8).max(20),
  amountPaise: z.number().int().positive('Payment amount must be greater than ₹0'),
  paymentMethod: z.enum(['cash', 'upi', 'bank_transfer', 'other']),
  referenceNumber: z.string().trim().max(100).optional().or(z.literal('')),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const manualCustomerEntrySchema = z.object({
  idempotencyKey: z.string().min(8).max(120),
  entryType: z.enum(['debit_adjustment', 'credit_note']),
  amountPaise: z.number().int().positive('Amount must be greater than ₹0'),
  reason: z.string().trim().min(2, 'Please provide a reason for this adjustment').max(300),
});
