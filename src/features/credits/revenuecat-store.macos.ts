import { NativeModules } from 'react-native';
import type { RevenueCatNativeStore } from '@sudobility/consumables_pages_rn';

export function getRevenueCatStore(): RevenueCatNativeStore {
  const bridge = NativeModules.MoosiacPurchases as
    RevenueCatNativeStore | undefined;
  if (!bridge)
    throw new Error('The Mac App Store billing module is unavailable.');
  return bridge;
}
