'use client';

import * as React from 'react';

export type AppLanguage = 'en' | 'ta';

const STORAGE_KEY = 'tradeflow-language';

const TRANSLATIONS: Record<string, { en: string; ta: string }> = {
  // Navigation & App Shell (Tamil + familiar English words)
  'nav.billingHome': { en: 'Billing Home', ta: 'பில் முகப்பு (Home)' },
  'nav.onionBilling': { en: 'Onion Billing', ta: 'வெங்காயம் பில் (Onion)' },
  'nav.functionOrders': { en: 'Function Orders', ta: 'விசேஷ ஆர்டர்கள் (Function)' },
  'nav.marriageFunction': { en: 'Marriage & Function Orders', ta: 'திருமணம் & விசேஷ ஆர்டர்கள்' },
  'nav.oldBills': { en: 'Old Bills', ta: 'பழைய பில்கள் (Bills)' },
  'nav.customers': { en: 'Customers', ta: 'வாடிக்கையாளர்கள்' },
  'nav.payments': { en: 'Payments', ta: 'பண வரவு (Payments)' },
  'nav.settings': { en: 'Settings', ta: 'அமைப்புகள் (Settings)' },
  'nav.management': { en: 'Management', ta: 'நிர்வாகம் (Management)' },
  'nav.productsRates': { en: 'Products & Rates', ta: 'பொருட்கள் & Rates' },
  'nav.inventory': { en: 'Inventory Stock', ta: 'சரக்கு இருப்பு (Stock)' },
  'nav.reports': { en: 'Business Reports', ta: 'அறிக்கைகள் (Reports)' },
  'nav.overview': { en: 'Analytics Overview', ta: 'வணிக சுருக்கம்' },
  'nav.newBill': { en: 'New Bill', ta: 'புதிய பில் (New)' },
  'nav.signOut': { en: 'Sign Out', ta: 'வெளியேறு (Logout)' },
  'nav.shopSettings': { en: 'Shop Settings', ta: 'கடை அமைப்புகள்' },
  'nav.more': { en: 'More', ta: 'மேலும்' },
  'nav.home': { en: 'Home', ta: 'முகப்பு' },
  'nav.onion': { en: 'Onion', ta: 'வெங்காயம்' },
  'nav.function': { en: 'Function', ta: 'விசேஷம்' },
  'nav.bills': { en: 'Bills', ta: 'பில்கள்' },

  // Home Selector
  'home.welcome': { en: 'Welcome', ta: 'வணக்கம்' },
  'home.subtitle': {
    en: 'Choose what bill you want to make today for',
    ta: 'இன்று எந்த Bill போட வேண்டும் என்பதைத் தேர்ந்தெடுக்கவும்:',
  },
  'home.optionA': { en: 'Option A', ta: 'Option A · விருப்பம்' },
  'home.optionB': { en: 'Option B', ta: 'Option B · விருப்பம்' },
  'home.onionDesc': {
    en: 'Regular wholesale onion sales — sacks, rates & customer credit.',
    ta: 'வெங்காயம் மொத்த விற்பனை — மூட்டை (Sack), விலை (Rate) & கடன்.',
  },
  'home.functionDesc': {
    en: 'Wholesale vegetables, fruits & function orders (தமிழ் + English).',
    ta: 'காய்கறிகள், பழங்கள் & திருமண விசேஷ மொத்த ஆர்டர்கள்.',
  },
  'home.createBill': { en: 'Create Bill', ta: 'பில் போடவும் (Create Bill)' },
  'home.continueBill': { en: 'Continue / Create Bill', ta: 'தொடரவும் / புதிய பில்' },
  'home.draftSaved': { en: 'Draft Saved', ta: 'வரைவு உள்ளது (Draft)' },
  'home.quickAccess': { en: 'Quick Access', ta: 'விரைவு அணுகல்' },
  'home.oldBillsDesc': { en: 'Onion & Function history', ta: 'வெங்காயம் & Function வரலாறு' },
  'home.customersDesc': { en: 'Search & accounts', ta: 'தேடல் & கணக்குகள்' },
  'home.paymentsDesc': { en: 'Collect & pending dues', ta: 'வசூல் & நிலுவை (Pending)' },
  'home.settingsDesc': { en: 'Shop details & language', ta: 'கடை விவரம் & Language' },
  'home.moreMgmt': { en: 'More Management Tools', ta: 'மேலும் நிர்வாக கருவிகள்' },
  'home.moreMgmtDesc': {
    en: 'Product catalogue & Tamil names, stock inventory, reports and analytics.',
    ta: 'பொருள் பட்டியல், தமிழ் பெயர்கள், Stock இருப்பு & Reports.',
  },

  // Common Billing
  'bill.customer': { en: 'Customer', ta: 'வாடிக்கையாளர் (Customer)' },
  'bill.quickAddCustomer': { en: 'Quick Add Customer', ta: 'புதிய Customer சேர்' },
  'bill.searchCustomer': {
    en: 'Search customer by name or phone number...',
    ta: 'பெயர் அல்லது Phone எண் மூலம் தேடவும்...',
  },
  'bill.change': { en: 'Change', ta: 'மாற்று' },
  'bill.oneTimeCustomer': { en: 'One-time customer', ta: 'ஒரு முறை வாடிக்கையாளர்' },
  'bill.grandTotal': { en: 'Grand Total', ta: 'மொத்த தொகை (Total)' },
  'bill.balance': { en: 'Balance', ta: 'மீதி (Balance)' },
  'bill.saveShare': { en: 'Save & Share Bill', ta: 'சேமி & Share (WhatsApp)' },
  'bill.startFresh': { en: 'Start Fresh', ta: 'புதிதாக தொடங்கு' },
  'bill.clearFresh': { en: 'Clear & Start Fresh', ta: 'அழித்து புதிதாக தொடங்கு' },
  'bill.offline': { en: 'Offline Mode', ta: 'Offline (இணையம் இல்லை)' },
  'bill.qty': { en: 'Qty', ta: 'அளவு (Qty)' },
  'bill.unitSize': { en: 'Unit / Size', ta: 'அலகு (Unit)' },
  'bill.rate': { en: 'Rate (₹)', ta: 'விலை (Rate ₹)' },
  'bill.amount': { en: 'Amount', ta: 'தொகை (Amount)' },
  'bill.addAnotherOnion': { en: 'Add Another Onion Item', ta: 'இன்னொரு வெங்காயம் சேர் (+)' },
  'bill.rememberRate': { en: 'Remember this rate for customer', ta: 'இந்த Rate-ஐ நினைவில் வை' },

  // Onion Billing
  'onion.title': { en: 'Onion Billing', ta: 'வெங்காயம் பில் (Onion Billing)' },
  'onion.subtitle': {
    en: 'Fast wholesale onion sales — modify rate directly without changing master price.',
    ta: 'விரைவான வெங்காய மொத்த விற்பனை — Master Rate மாற்றாமல் நேரடியாக விலை மாற்றலாம்.',
  },
  'onion.draftRestored': {
    en: 'Your unfinished Onion Bill draft was restored automatically.',
    ta: 'முழுமையடையாத வெங்காயம் Bill வரைவு (Draft) மீட்டெடுக்கப்பட்டது.',
  },
  'onion.itemsHeading': { en: 'Onion Items', ta: 'வெங்காயம் வகைகள் (Items)' },
  'onion.variety': { en: 'Onion Variety', ta: 'வெங்காய வகை' },

  // Function Billing
  'func.title': { en: 'Marriage & Function Order Sheet', ta: 'திருமணம் & விசேஷ ஆர்டர் (Function Sheet)' },
  'func.subtitle': {
    en: 'All 80 products are preloaded — just enter Quantity and Rate. Blank rows are skipped automatically.',
    ta: '80 பொருட்களும் தயாராக உள்ளன — Qty மற்றும் Rate மட்டும் போடுங்கள். காலி வரிசைகள் தானாகத் தவிர்க்கப்படும்.',
  },
  'func.draftRestored': {
    en: 'Your unfinished Function Order draft was restored automatically.',
    ta: 'முழுமையடையாத விசேஷ Order வரைவு (Draft) மீட்டெடுக்கப்பட்டது.',
  },
  'func.detailsOptional': {
    en: 'Function Details (Optional — event type, date, location)',
    ta: 'விசேஷ விவரங்கள் (Optional — தேதி, இடம்)',
  },
  'func.tabAll': { en: 'All Products (80)', ta: 'அனைத்தும் (All 80)' },
  'func.tabVeg': { en: 'Vegetables (1–52)', ta: 'காய்கறிகள் (1–52)' },
  'func.tabChinese': { en: 'Chinese Items (53–71)', ta: 'Chinese வகைகள் (53–71)' },
  'func.tabFruits': { en: 'Fruits (72–80)', ta: 'பழங்கள் / Fruits (72–80)' },
  'func.tabSelected': { en: 'Selected Only', ta: 'தேர்ந்தெடுத்தவை (Selected)' },
  'func.addExtra': { en: 'Add Extra Product', ta: 'கூடுதல் பொருள் (Extra)' },
  'func.quickSearch': {
    en: 'Optional quick jump — search English, தமிழ், or S.No...',
    ta: 'விரைவு தேடல் — தமிழ், English அல்லது எண்...',
  },

  // Payment Details Panel
  'pay.title': { en: 'Payment Details', ta: 'பண விவரங்கள் (Payment Details)' },
  'pay.grandTotal': { en: 'Grand Total', ta: 'மொத்த தொகை (Total)' },
  'pay.received': { en: 'Amount Received', ta: 'பெற்ற தொகை (Received)' },
  'pay.remaining': { en: 'Remaining Balance', ta: 'மீதித் தொகை (Balance)' },
  'pay.fullPayment': { en: 'Full Payment', ta: 'முழு தொகை (Full)' },
  'pay.noPayment': { en: 'No Payment (Unpaid)', ta: 'பணம் இல்லை (Unpaid)' },
  'pay.method': { en: 'Payment Method', ta: 'செலுத்தும் முறை (Method)' },
  'pay.cash': { en: 'Cash', ta: 'ரொக்கம் (Cash)' },
  'pay.upi': { en: 'UPI / GPay / PhonePe', ta: 'UPI / GPay / PhonePe' },
  'pay.bank': { en: 'Bank Transfer', ta: 'வங்கி பரிமாற்றம் (Bank)' },
  'pay.other': { en: 'Credit / Other', ta: 'கடன் (Credit)' },
  'pay.paid': { en: 'Paid', ta: 'Paid (முழுமை)' },
  'pay.partial': { en: 'Partially Paid', ta: 'பகுதி (Partial)' },
  'pay.unpaid': { en: 'Unpaid', ta: 'நிலுவை (Unpaid)' },
  'pay.notesLabel': { en: 'Bill Notes (Optional)', ta: 'பில் குறிப்புகள் (Notes - Optional)' },
  'pay.notesPlaceholder': {
    en: 'Any delivery instruction or remark...',
    ta: 'Delivery குறிப்பு அல்லது பிற தகவல்...',
  },

  // Old Bills
  'inv.title': { en: 'Old Bills', ta: 'பழைய பில்கள் (Old Bills)' },
  'inv.subtitle': {
    en: 'Separate history for Onion Bills and Marriage & Function Orders.',
    ta: 'வெங்காயம் மற்றும் Function Bill தனித்தனி வரலாறு.',
  },
  'inv.allBills': { en: 'All Bills', ta: 'அனைத்து Bills' },
  'inv.onionBills': { en: 'Onion Bills', ta: 'வெங்காயம் Bills' },
  'inv.functionBills': { en: 'Function Bills', ta: 'விசேஷ Bills' },

  // Settings
  'set.language': { en: 'App Language / மொழி', ta: 'செயலி மொழி / App Language' },
  'set.languageDesc': {
    en: 'Switch the entire software interface between English and Tamil instantly (like Light / Dark mode).',
    ta: 'முழு செயலியையும் தமிழ் (Tamil + English) மற்றும் English இடையே உடனடியாக மாற்றலாம்.',
  },
  'set.englishMode': { en: 'English Mode', ta: 'English Mode' },
  'set.tamilMode': { en: 'Tamil Mode (தமிழ்)', ta: 'தமிழ் + English (Tamil Mode)' },
};

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  t: (key: string, fallback?: string) => string;
  isTamil: boolean;
}

const LanguageContext = React.createContext<LanguageContextValue>({
  language: 'en',
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (key, fallback) => TRANSLATIONS[key]?.en ?? fallback ?? key,
  isTamil: false,
});

function subscribeToLanguage(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener('tradeflow-lang-change', handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener('tradeflow-lang-change', handler);
    window.removeEventListener('storage', handler);
  };
}

function getLanguageSnapshot(): AppLanguage {
  if (typeof window === 'undefined') return 'en';
  return window.localStorage.getItem(STORAGE_KEY) === 'ta' ? 'ta' : 'en';
}

const emptyHydrationSubscribe = () => () => {};

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const storedLanguage = React.useSyncExternalStore(
    subscribeToLanguage,
    getLanguageSnapshot,
    (): AppLanguage => 'en'
  );
  const hydrated = React.useSyncExternalStore(
    emptyHydrationSubscribe,
    () => true,
    () => false
  );

  const language: AppLanguage = hydrated ? storedLanguage : 'en';

  React.useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language === 'ta' ? 'ta' : 'en';
    }
  }, [language]);

  const setLanguage = React.useCallback((next: AppLanguage) => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(STORAGE_KEY, next);
    window.dispatchEvent(new Event('tradeflow-lang-change'));
  }, []);

  const toggleLanguage = React.useCallback(() => {
    setLanguage(language === 'ta' ? 'en' : 'ta');
  }, [language, setLanguage]);

  const t = React.useCallback(
    (key: string, fallback?: string) => {
      const entry = TRANSLATIONS[key];
      if (entry) return language === 'ta' ? entry.ta : entry.en;
      return fallback ?? key;
    },
    [language]
  );

  const value = React.useMemo(
    () => ({
      language,
      setLanguage,
      toggleLanguage,
      t,
      isTamil: language === 'ta',
    }),
    [language, setLanguage, toggleLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return React.useContext(LanguageContext);
}

/**
 * Helper to supply Tamil reference text for common onion product names
 * even if the database row doesn't have `tamil_name` populated yet.
 */
export function getOnionTamilReference(name: string, existingTamil?: string | null): string {
  if (existingTamil && existingTamil.trim()) return existingTamil.trim();
  const n = name.toLowerCase();
  if (n.includes('small') || n.includes('shallot') || n.includes('sambar')) {
    return n.includes('sack') ? 'சின்ன வெங்காய மூட்டை' : 'சின்ன வெங்காயம்';
  }
  if (n.includes('white')) {
    return n.includes('sack') ? 'வெள்ளை வெங்காய மூட்டை' : 'வெள்ளை வெங்காயம்';
  }
  if (n.includes('big') || n.includes('bellary') || n.includes('large') || n.includes('red')) {
    return n.includes('sack') ? 'பெரிய வெங்காய மூட்டை' : 'பெரிய வெங்காயம்';
  }
  if (n.includes('medium')) {
    return n.includes('sack') ? 'நடுத்தர வெங்காய மூட்டை' : 'நடுத்தர வெங்காயம்';
  }
  if (n.includes('garlic')) return 'பூண்டு';
  if (n.includes('onion')) {
    return n.includes('sack') ? 'வெங்காய மூட்டை' : 'வெங்காயம்';
  }
  return '';
}

export function getUnitTamilReference(unit: string): string {
  const map: Record<string, string> = {
    sack: 'மூட்டை',
    '50 kg sack': '50 கிலோ மூட்டை',
    '40 kg sack': '40 கிலோ மூட்டை',
    '25 kg sack': '25 கிலோ மூட்டை',
    kg: 'கிலோ',
    bag: 'பை',
    gram: 'கிராம்',
    piece: 'எண்ணிக்கை',
    bunch: 'கட்டு',
    box: 'பெட்டி',
    dozen: 'டஜன்',
  };
  return map[unit.trim().toLowerCase()] ?? '';
}
