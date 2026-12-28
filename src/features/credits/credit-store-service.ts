import { Platform } from 'react-native';
import {
  ConsumablesApiClient,
  initializeConsumables,
  isConsumablesInitialized,
  setConsumablesUserId,
} from '@sudobility/consumables_client';
import { createNativeCreditAdapter } from '@sudobility/consumables_pages_rn';
import { CONSTANTS } from '@/config/constants';
import { getNetworkClient, readWorkspaceId } from '@/config/server';
import { authenticated } from '@/features/account/useAccountClients';
import { getRevenueCatStore } from './revenuecat-store';

const apiKey =
  Platform.OS === 'ios'
    ? CONSTANTS.REVENUECAT_API_KEY_IOS
    : Platform.OS === 'android'
      ? CONSTANTS.REVENUECAT_API_KEY_ANDROID
      : Platform.OS === 'macos'
        ? CONSTANTS.REVENUECAT_API_KEY_MACOS
        : '';

let purchaseInProgress = false;

export function creditPurchaseInProgress() {
  return purchaseInProgress;
}

export async function runCreditPurchase<T>(
  purchase: () => Promise<T>,
): Promise<T | undefined> {
  if (purchaseInProgress) return;
  purchaseInProgress = true;
  try {
    return await purchase();
  } finally {
    purchaseInProgress = false;
  }
}

export function hasNativeCreditStore(): boolean {
  return Boolean(CONSTANTS.API_URL && apiKey);
}

export function initializeCreditStore(getToken: () => Promise<string | null>) {
  if (!hasNativeCreditStore() || isConsumablesInitialized()) return;
  initializeConsumables({
    adapter: createNativeCreditAdapter({
      apiKey,
      source: Platform.OS === 'android' ? 'google' : 'apple',
      getStore: getRevenueCatStore,
    }),
    apiClient: new ConsumablesApiClient({
      baseUrl: CONSTANTS.API_URL,
      getEntityId: readWorkspaceId,
      entityHeaderName: 'X-Entity-Id',
      checkoutPath: '/checkout',
      networkClient: authenticated(getNetworkClient(), getToken),
    }),
  });
}

/** The adapter binds all purchases to the signed-in app user. */
export function syncCreditStoreUser(userId?: string) {
  if (hasNativeCreditStore()) {
    void setConsumablesUserId(userId).catch(() => {
      // The adapter retries SDK sign-in when the user next requests a purchase.
    });
  }
}
