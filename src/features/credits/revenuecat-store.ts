import type { RevenueCatNativeStore } from '@sudobility/consumables_pages_rn';

export function getRevenueCatStore(): RevenueCatNativeStore {
  const sdk = require('react-native-purchases') as {
    default: RevenueCatNativeStore;
  };
  return sdk.default;
}
