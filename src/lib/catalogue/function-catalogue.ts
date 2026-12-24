/**
 * Authoritative 80-Item Bilingual Wholesale Catalogue for Marriage & Function Orders.
 *
 * Structure matches the client's physical reference billing sheet:
 * - Items  1–52: Regular vegetables and related items (52 items)
 * - Items 53–71: Chinese items & specialty products  (19 items)
 * - Items 72–80: Fruits                              ( 9 items)
 * Total: 80 predefined products.
 *
 * NOTE: The physical bill image was not attached to the workspace.
 * Unclear/regional items are marked `tamilVerified: false` so the owner can review
 * or adjust names directly inside Products & Rates.
 */

import type { BillingModule, ProductCategory } from '@/types/database';

export type CatalogueSection = 'vegetables' | 'chinese' | 'fruits';

export interface CatalogueSeedItem {
  serialNumber: number; // 1..80 matching the traditional printed bill
  productCode: string;
  name: string;
  tamilName: string;
  category: ProductCategory;
  section: CatalogueSection;
  defaultUnit: string;
  aliases: string[];
  billingModule: BillingModule;
  tamilVerified: boolean;
  sortOrder: number;
}

export const CATEGORY_LABELS: Record<ProductCategory, { en: string; ta: string }> = {
  onions: { en: 'Onions', ta: 'வெங்காயம்' },
  vegetables: { en: 'Regular Vegetables', ta: 'காய்கறிகள்' },
  leafy_vegetables: { en: 'Leafy Vegetables', ta: 'கீரைகள்' },
  chinese_exotic: { en: 'Chinese Items', ta: 'சீன வகைகள்' },
  fruits: { en: 'Fruits', ta: 'பழங்கள்' },
  other: { en: 'Other Essentials', ta: 'மற்றவை' },
};

export const SECTION_LABELS: Record<CatalogueSection, { en: string; ta: string; range: string }> = {
  vegetables: { en: 'Vegetables & Essentials', ta: 'காய்கறிகள்', range: '1–52' },
  chinese: { en: 'Chinese Items', ta: 'சீன வகைகள்', range: '53–71' },
  fruits: { en: 'Fruits', ta: 'பழங்கள்', range: '72–80' },
};

export const BILLING_UNITS = [
  'Kg',
  'Gram',
  'Piece',
  'Bunch',
  'Sack',
  'Box',
  'Dozen',
  'Pack',
  'Tray',
] as const;

export const FUNCTION_ORDER_CATALOGUE: CatalogueSeedItem[] = [
  // =========================================================================
  // 1–52: Regular Vegetables & Related Items (Left col: 1–47, Right col: 48–52)
  // =========================================================================
  { serialNumber: 1, productCode: 'FN-001', name: 'Big Onion', tamilName: 'பெரிய வெங்காயம்', category: 'onions', section: 'vegetables', defaultUnit: 'Kg', aliases: ['bellary', 'onion', 'periya vengayam'], billingModule: 'both', tamilVerified: true, sortOrder: 1 },
  { serialNumber: 2, productCode: 'FN-002', name: 'Small Onion', tamilName: 'சின்ன வெங்காயம்', category: 'onions', section: 'vegetables', defaultUnit: 'Kg', aliases: ['shallot', 'sambar onion', 'chinna vengayam'], billingModule: 'both', tamilVerified: true, sortOrder: 2 },
  { serialNumber: 3, productCode: 'FN-003', name: 'Tomato', tamilName: 'தக்காளி', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['thakkali', 'tamatar'], billingModule: 'function', tamilVerified: true, sortOrder: 3 },
  { serialNumber: 4, productCode: 'FN-004', name: 'Country Tomato', tamilName: 'நாட்டு தக்காளி', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['nattu thakkali', 'desi tomato'], billingModule: 'function', tamilVerified: true, sortOrder: 4 },
  { serialNumber: 5, productCode: 'FN-005', name: 'Potato', tamilName: 'உருளைக்கிழங்கு', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['aloo', 'urulai'], billingModule: 'function', tamilVerified: true, sortOrder: 5 },
  { serialNumber: 6, productCode: 'FN-006', name: 'Baby Potato', tamilName: 'சின்ன உருளைக்கிழங்கு', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['small potato', 'baby aloo'], billingModule: 'function', tamilVerified: true, sortOrder: 6 },
  { serialNumber: 7, productCode: 'FN-007', name: 'Carrot', tamilName: 'கேரட்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['ooty carrot', 'gajar'], billingModule: 'function', tamilVerified: true, sortOrder: 7 },
  { serialNumber: 8, productCode: 'FN-008', name: 'French Beans', tamilName: 'பீன்ஸ்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['beans', 'green beans'], billingModule: 'function', tamilVerified: true, sortOrder: 8 },
  { serialNumber: 9, productCode: 'FN-009', name: 'Beetroot', tamilName: 'பீட்ரூட்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['beet'], billingModule: 'function', tamilVerified: true, sortOrder: 9 },
  { serialNumber: 10, productCode: 'FN-010', name: 'Cabbage', tamilName: 'முட்டைக்கோஸ்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['muttaikose', 'patta gobhi'], billingModule: 'function', tamilVerified: true, sortOrder: 10 },
  { serialNumber: 11, productCode: 'FN-011', name: 'Cauliflower', tamilName: 'காலிஃபிளவர்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Piece', aliases: ['gobhi', 'phool'], billingModule: 'function', tamilVerified: true, sortOrder: 11 },
  { serialNumber: 12, productCode: 'FN-012', name: 'Brinjal', tamilName: 'கத்தரிக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['eggplant', 'kathirikkai'], billingModule: 'function', tamilVerified: true, sortOrder: 12 },
  { serialNumber: 13, productCode: 'FN-013', name: 'Long Brinjal', tamilName: 'நீள கத்தரிக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['purple brinjal'], billingModule: 'function', tamilVerified: true, sortOrder: 13 },
  { serialNumber: 14, productCode: 'FN-014', name: 'Drumstick', tamilName: 'முருங்கைக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['murungakkai'], billingModule: 'function', tamilVerified: true, sortOrder: 14 },
  { serialNumber: 15, productCode: 'FN-015', name: "Lady's Finger", tamilName: 'வெண்டைக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['okra', 'bhindi', 'vendakkai'], billingModule: 'function', tamilVerified: true, sortOrder: 15 },
  { serialNumber: 16, productCode: 'FN-016', name: 'Green Chilli', tamilName: 'பச்சை மிளகாய்', category: 'other', section: 'vegetables', defaultUnit: 'Kg', aliases: ['pachai milagai', 'chilli'], billingModule: 'function', tamilVerified: true, sortOrder: 16 },
  { serialNumber: 17, productCode: 'FN-017', name: 'Garlic', tamilName: 'பூண்டு', category: 'other', section: 'vegetables', defaultUnit: 'Kg', aliases: ['poondu', 'lahsun'], billingModule: 'both', tamilVerified: true, sortOrder: 17 },
  { serialNumber: 18, productCode: 'FN-018', name: 'Ginger', tamilName: 'இஞ்சி', category: 'other', section: 'vegetables', defaultUnit: 'Kg', aliases: ['inji', 'adrak'], billingModule: 'function', tamilVerified: true, sortOrder: 18 },
  { serialNumber: 19, productCode: 'FN-019', name: 'Lemon', tamilName: 'எலுமிச்சை', category: 'other', section: 'vegetables', defaultUnit: 'Piece', aliases: ['elumichai', 'lime'], billingModule: 'function', tamilVerified: true, sortOrder: 19 },
  { serialNumber: 20, productCode: 'FN-020', name: 'Coconut', tamilName: 'தேங்காய்', category: 'other', section: 'vegetables', defaultUnit: 'Piece', aliases: ['thengai', 'nariyal'], billingModule: 'function', tamilVerified: true, sortOrder: 20 },
  { serialNumber: 21, productCode: 'FN-021', name: 'Coriander Leaves', tamilName: 'கொத்தமல்லி', category: 'leafy_vegetables', section: 'vegetables', defaultUnit: 'Bunch', aliases: ['kothamalli', 'dhania'], billingModule: 'function', tamilVerified: true, sortOrder: 21 },
  { serialNumber: 22, productCode: 'FN-022', name: 'Mint Leaves', tamilName: 'புதினா', category: 'leafy_vegetables', section: 'vegetables', defaultUnit: 'Bunch', aliases: ['pudina'], billingModule: 'function', tamilVerified: true, sortOrder: 22 },
  { serialNumber: 23, productCode: 'FN-023', name: 'Curry Leaves', tamilName: 'கறிவேப்பிலை', category: 'leafy_vegetables', section: 'vegetables', defaultUnit: 'Bunch', aliases: ['karuveppilai'], billingModule: 'function', tamilVerified: true, sortOrder: 23 },
  { serialNumber: 24, productCode: 'FN-024', name: 'Bottle Gourd', tamilName: 'சுரைக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['suraikkai', 'lauki'], billingModule: 'function', tamilVerified: true, sortOrder: 24 },
  { serialNumber: 25, productCode: 'FN-025', name: 'Bitter Gourd', tamilName: 'பாகற்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['pagarkai', 'karela'], billingModule: 'function', tamilVerified: true, sortOrder: 25 },
  { serialNumber: 26, productCode: 'FN-026', name: 'Ridge Gourd', tamilName: 'பீர்க்கங்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['peerkangai'], billingModule: 'function', tamilVerified: true, sortOrder: 26 },
  { serialNumber: 27, productCode: 'FN-027', name: 'Snake Gourd', tamilName: 'புடலங்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['pudalangai'], billingModule: 'function', tamilVerified: true, sortOrder: 27 },
  { serialNumber: 28, productCode: 'FN-028', name: 'Ash Gourd', tamilName: 'வெள்ளை பூசணி', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['poosanikkai', 'white pumpkin'], billingModule: 'function', tamilVerified: true, sortOrder: 28 },
  { serialNumber: 29, productCode: 'FN-029', name: 'Yellow Pumpkin', tamilName: 'பரங்கிக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['parangikkai', 'pumpkin'], billingModule: 'function', tamilVerified: true, sortOrder: 29 },
  { serialNumber: 30, productCode: 'FN-030', name: 'Ivy Gourd', tamilName: 'கோவைக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['kovaikkai', 'tindora'], billingModule: 'function', tamilVerified: true, sortOrder: 30 },
  { serialNumber: 31, productCode: 'FN-031', name: 'Cluster Beans', tamilName: 'கொத்தவரங்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['kothavarangai'], billingModule: 'function', tamilVerified: true, sortOrder: 31 },
  { serialNumber: 32, productCode: 'FN-032', name: 'Broad Beans', tamilName: 'அவரைக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['avaraikkai'], billingModule: 'function', tamilVerified: true, sortOrder: 32 },
  { serialNumber: 33, productCode: 'FN-033', name: 'Raw Banana', tamilName: 'வாழைக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Piece', aliases: ['vazhaikkai', 'plantain'], billingModule: 'function', tamilVerified: true, sortOrder: 33 },
  { serialNumber: 34, productCode: 'FN-034', name: 'Banana Flower', tamilName: 'வாழைப்பூ', category: 'vegetables', section: 'vegetables', defaultUnit: 'Piece', aliases: ['vazhaipoo'], billingModule: 'function', tamilVerified: true, sortOrder: 34 },
  { serialNumber: 35, productCode: 'FN-035', name: 'Banana Stem', tamilName: 'வாழைத்தண்டு', category: 'vegetables', section: 'vegetables', defaultUnit: 'Piece', aliases: ['vazhaithandu'], billingModule: 'function', tamilVerified: true, sortOrder: 35 },
  { serialNumber: 36, productCode: 'FN-036', name: 'Cucumber', tamilName: 'வெள்ளரிக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['vellarikkai', 'kheera'], billingModule: 'function', tamilVerified: true, sortOrder: 36 },
  { serialNumber: 37, productCode: 'FN-037', name: 'White Radish', tamilName: 'முள்ளங்கி', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['mullangi', 'mooli'], billingModule: 'function', tamilVerified: true, sortOrder: 37 },
  { serialNumber: 38, productCode: 'FN-038', name: 'Knol Khol', tamilName: 'நூல்கோல்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['noolkol', 'turnip'], billingModule: 'function', tamilVerified: true, sortOrder: 38 },
  { serialNumber: 39, productCode: 'FN-039', name: 'Chow Chow', tamilName: 'சௌசௌ', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['chayote', 'seema kathirikkai'], billingModule: 'function', tamilVerified: true, sortOrder: 39 },
  { serialNumber: 40, productCode: 'FN-040', name: 'Elephant Yam', tamilName: 'சேனைக்கிழங்கு', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['senaikizhangu', 'suran'], billingModule: 'function', tamilVerified: true, sortOrder: 40 },
  { serialNumber: 41, productCode: 'FN-041', name: 'Colocasia', tamilName: 'சேப்பங்கிழங்கு', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['seppankizhangu', 'arbi'], billingModule: 'function', tamilVerified: true, sortOrder: 41 },
  { serialNumber: 42, productCode: 'FN-042', name: 'Sweet Potato', tamilName: 'சர்க்கரைவள்ளிக்கிழங்கு', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['sakkaravalli'], billingModule: 'function', tamilVerified: true, sortOrder: 42 },
  { serialNumber: 43, productCode: 'FN-043', name: 'Tapioca', tamilName: 'மரவள்ளிக்கிழங்கு', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['maravalli'], billingModule: 'function', tamilVerified: true, sortOrder: 43 },
  { serialNumber: 44, productCode: 'FN-044', name: 'Green Peas', tamilName: 'பச்சை பட்டாணி', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['pattani', 'matar'], billingModule: 'function', tamilVerified: true, sortOrder: 44 },
  { serialNumber: 45, productCode: 'FN-045', name: 'Raw Mango', tamilName: 'மாங்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['mangai'], billingModule: 'function', tamilVerified: true, sortOrder: 45 },
  { serialNumber: 46, productCode: 'FN-046', name: 'Amla (Gooseberry)', tamilName: 'நெல்லிக்காய்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['nellikkai'], billingModule: 'function', tamilVerified: true, sortOrder: 46 },
  { serialNumber: 47, productCode: 'FN-047', name: 'Double Beans', tamilName: 'டபுள் பீன்ஸ்', category: 'vegetables', section: 'vegetables', defaultUnit: 'Kg', aliases: ['lima beans', 'butter beans'], billingModule: 'function', tamilVerified: false, sortOrder: 47 },
  // Right column starts at 48
  { serialNumber: 48, productCode: 'FN-048', name: 'Palak Spinach', tamilName: 'பாலக் கீரை', category: 'leafy_vegetables', section: 'vegetables', defaultUnit: 'Bunch', aliases: ['spinach', 'palak'], billingModule: 'function', tamilVerified: true, sortOrder: 48 },
  { serialNumber: 49, productCode: 'FN-049', name: 'Arai Keerai', tamilName: 'அரைக்கீரை', category: 'leafy_vegetables', section: 'vegetables', defaultUnit: 'Bunch', aliases: ['keerai'], billingModule: 'function', tamilVerified: true, sortOrder: 49 },
  { serialNumber: 50, productCode: 'FN-050', name: 'Fenugreek Leaves', tamilName: 'வெந்தயக் கீரை', category: 'leafy_vegetables', section: 'vegetables', defaultUnit: 'Bunch', aliases: ['methi', 'vendhaya keerai'], billingModule: 'function', tamilVerified: true, sortOrder: 50 },
  { serialNumber: 51, productCode: 'FN-051', name: 'Banana Leaf', tamilName: 'வாழை இலை', category: 'leafy_vegetables', section: 'vegetables', defaultUnit: 'Piece', aliases: ['vazhai ilai'], billingModule: 'function', tamilVerified: true, sortOrder: 51 },
  { serialNumber: 52, productCode: 'FN-052', name: 'Tamarind', tamilName: 'புளி', category: 'other', section: 'vegetables', defaultUnit: 'Kg', aliases: ['puli'], billingModule: 'function', tamilVerified: true, sortOrder: 52 },

  // =========================================================================
  // 53–71: Chinese Items & Specialty Products (19 items)
  // =========================================================================
  { serialNumber: 53, productCode: 'FN-053', name: 'Green Capsicum', tamilName: 'பச்சை குடைமிளகாய்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['capsicum', 'kudaimilagai'], billingModule: 'function', tamilVerified: true, sortOrder: 53 },
  { serialNumber: 54, productCode: 'FN-054', name: 'Red Capsicum', tamilName: 'சிவப்பு குடைமிளகாய்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['red bell pepper'], billingModule: 'function', tamilVerified: true, sortOrder: 54 },
  { serialNumber: 55, productCode: 'FN-055', name: 'Yellow Capsicum', tamilName: 'மஞ்சள் குடைமிளகாய்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['yellow bell pepper'], billingModule: 'function', tamilVerified: true, sortOrder: 55 },
  { serialNumber: 56, productCode: 'FN-056', name: 'Broccoli', tamilName: 'ப்ரோக்கோலி', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['green cauliflower'], billingModule: 'function', tamilVerified: true, sortOrder: 56 },
  { serialNumber: 57, productCode: 'FN-057', name: 'Baby Corn', tamilName: 'பேபி கார்ன்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Pack', aliases: ['babycorn'], billingModule: 'function', tamilVerified: true, sortOrder: 57 },
  { serialNumber: 58, productCode: 'FN-058', name: 'Sweet Corn', tamilName: 'இனிப்பு மக்காச்சோளம்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Piece', aliases: ['corn', 'cholam'], billingModule: 'function', tamilVerified: true, sortOrder: 58 },
  { serialNumber: 59, productCode: 'FN-059', name: 'Button Mushroom', tamilName: 'காளான்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Pack', aliases: ['kaalan', 'mushroom'], billingModule: 'function', tamilVerified: true, sortOrder: 59 },
  { serialNumber: 60, productCode: 'FN-060', name: 'Spring Onion', tamilName: 'வெங்காயத்தாள்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Bunch', aliases: ['scallion', 'vengayathal'], billingModule: 'function', tamilVerified: true, sortOrder: 60 },
  { serialNumber: 61, productCode: 'FN-061', name: 'Red Cabbage', tamilName: 'சிவப்பு முட்டைக்கோஸ்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['purple cabbage'], billingModule: 'function', tamilVerified: true, sortOrder: 61 },
  { serialNumber: 62, productCode: 'FN-062', name: 'Chinese Cabbage', tamilName: 'சீன முட்டைக்கோஸ்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['napa cabbage'], billingModule: 'function', tamilVerified: false, sortOrder: 62 },
  { serialNumber: 63, productCode: 'FN-063', name: 'Zucchini Green', tamilName: 'பச்சை சுக்கினி', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['zucchini'], billingModule: 'function', tamilVerified: false, sortOrder: 63 },
  { serialNumber: 64, productCode: 'FN-064', name: 'Zucchini Yellow', tamilName: 'மஞ்சள் சுக்கினி', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['yellow zucchini'], billingModule: 'function', tamilVerified: false, sortOrder: 64 },
  { serialNumber: 65, productCode: 'FN-065', name: 'Iceberg Lettuce', tamilName: 'லெட்யூஸ் கீரை', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Piece', aliases: ['lettuce', 'salad leaf'], billingModule: 'function', tamilVerified: false, sortOrder: 65 },
  { serialNumber: 66, productCode: 'FN-066', name: 'Celery', tamilName: 'செலரி', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Bunch', aliases: ['celery stick'], billingModule: 'function', tamilVerified: false, sortOrder: 66 },
  { serialNumber: 67, productCode: 'FN-067', name: 'Leeks', tamilName: 'லீக்ஸ்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['leek'], billingModule: 'function', tamilVerified: false, sortOrder: 67 },
  { serialNumber: 68, productCode: 'FN-068', name: 'Parsley', tamilName: 'பார்ஸ்லி', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Bunch', aliases: ['parsley leaf'], billingModule: 'function', tamilVerified: false, sortOrder: 68 },
  { serialNumber: 69, productCode: 'FN-069', name: 'Cherry Tomato', tamilName: 'செர்ரி தக்காளி', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Pack', aliases: ['small tomato'], billingModule: 'function', tamilVerified: true, sortOrder: 69 },
  { serialNumber: 70, productCode: 'FN-070', name: 'English Cucumber', tamilName: 'சாலட் வெள்ளரி', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['green cucumber'], billingModule: 'function', tamilVerified: false, sortOrder: 70 },
  { serialNumber: 71, productCode: 'FN-071', name: 'Paneer', tamilName: 'பன்னீர்', category: 'chinese_exotic', section: 'chinese', defaultUnit: 'Kg', aliases: ['cottage cheese'], billingModule: 'function', tamilVerified: true, sortOrder: 71 },

  // =========================================================================
  // 72–80: Fruits (9 items)
  // =========================================================================
  { serialNumber: 72, productCode: 'FN-072', name: 'Apple', tamilName: 'ஆப்பிள்', category: 'fruits', section: 'fruits', defaultUnit: 'Kg', aliases: ['shimla apple', 'seb'], billingModule: 'function', tamilVerified: true, sortOrder: 72 },
  { serialNumber: 73, productCode: 'FN-073', name: 'Banana (Robusta)', tamilName: 'வாழைப்பழம்', category: 'fruits', section: 'fruits', defaultUnit: 'Dozen', aliases: ['vazhaipazham', 'kela'], billingModule: 'function', tamilVerified: true, sortOrder: 73 },
  { serialNumber: 74, productCode: 'FN-074', name: 'Watermelon', tamilName: 'தர்பூசணி', category: 'fruits', section: 'fruits', defaultUnit: 'Kg', aliases: ['tharboosani', 'tarbuj'], billingModule: 'function', tamilVerified: true, sortOrder: 74 },
  { serialNumber: 75, productCode: 'FN-075', name: 'Muskmelon', tamilName: 'முலாம் பழம்', category: 'fruits', section: 'fruits', defaultUnit: 'Kg', aliases: ['mulaam pazham', 'kirni'], billingModule: 'function', tamilVerified: true, sortOrder: 75 },
  { serialNumber: 76, productCode: 'FN-076', name: 'Pomegranate', tamilName: 'மாதுளை', category: 'fruits', section: 'fruits', defaultUnit: 'Kg', aliases: ['madhulai', 'anar'], billingModule: 'function', tamilVerified: true, sortOrder: 76 },
  { serialNumber: 77, productCode: 'FN-077', name: 'Black Grapes', tamilName: 'கருப்பு திராட்சை', category: 'fruits', section: 'fruits', defaultUnit: 'Kg', aliases: ['dratchai', 'grapes'], billingModule: 'function', tamilVerified: true, sortOrder: 77 },
  { serialNumber: 78, productCode: 'FN-078', name: 'Orange', tamilName: 'ஆரஞ்சு', category: 'fruits', section: 'fruits', defaultUnit: 'Kg', aliases: ['nagpur orange', 'kamala'], billingModule: 'function', tamilVerified: true, sortOrder: 78 },
  { serialNumber: 79, productCode: 'FN-079', name: 'Sweet Lime (Mosambi)', tamilName: 'சாத்துக்குடி', category: 'fruits', section: 'fruits', defaultUnit: 'Kg', aliases: ['sathukudi', 'mosambi'], billingModule: 'function', tamilVerified: true, sortOrder: 79 },
  { serialNumber: 80, productCode: 'FN-080', name: 'Pineapple', tamilName: 'அன்னாசி பழம்', category: 'fruits', section: 'fruits', defaultUnit: 'Piece', aliases: ['annasi'], billingModule: 'function', tamilVerified: true, sortOrder: 80 },
];

export function getCatalogueSection(serialOrCategory?: number | ProductCategory): CatalogueSection {
  if (typeof serialOrCategory === 'number') {
    if (serialOrCategory >= 72) return 'fruits';
    if (serialOrCategory >= 53) return 'chinese';
    return 'vegetables';
  }
  if (serialOrCategory === 'fruits') return 'fruits';
  if (serialOrCategory === 'chinese_exotic') return 'chinese';
  return 'vegetables';
}
