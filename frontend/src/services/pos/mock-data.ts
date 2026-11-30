import { PosSettings } from './types';

export const DEFAULT_POS_SETTINGS: PosSettings = {
  storeName: 'Nirvagam Store',
  storeAddress: '',
  storePhone: '',
  gstin: '',
  paperSize: '80mm',
  receiptHeader: 'Tax Invoice',
  receiptFooter: 'Thank you for shopping with us! Visit again.',
  defaultTaxRate: 5,
  soundEnabled: true,
  cashDrawerEnabled: false,
};
