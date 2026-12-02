import { PosSettings } from './types';

export const DEFAULT_POS_SETTINGS: PosSettings = {
  storeName: '',
  storeAddress: '',
  storePhone: '',
  gstin: '',
  paperSize: '80mm',
  receiptHeader: 'Tax Invoice',
  receiptFooter: '',
  defaultTaxRate: 0,
  soundEnabled: true,
  cashDrawerEnabled: false,
};
