import type { RevenueCatNativeStore } from '@sudobility/consumables_pages_rn';

export function getRevenueCatStore(): RevenueCatNativeStore {
  throw new Error('Windows purchases use the web credit store.');
}
