/**
 * The credit store's wiring: one payment layer for every platform.
 *
 * `@sudobility/consumables_pages` → `@sudobility/payments` reach the store of
 * the platform the build runs on: the App Store on iOS and macOS, Google Play
 * on Android, and on Windows RevenueCat Web Billing for the catalog with the
 * checkout in the browser (`<web app>/<lang>/checkout?kind=credits&workspace=…`).
 * This file names no store and loads no SDK; it gives the keys, the web app's
 * address and the workspace, and keeps what is this app's own: one purchase at
 * a time, and asking the shared adapter for a store purchase that is
 * confirmed by the store's own transaction for exactly the package and the
 * account that asked.
 */
import i18next from 'i18next';
import {
  ConsumablesApiClient,
  initializeConsumables,
  isConsumablesInitialized,
  setConsumablesUserId,
} from '@sudobility/consumables_client';
import type { ConsumablesAdapter } from '@sudobility/consumables_client';
import {
  configureCreditPayments,
  createCreditAdapter,
} from '@sudobility/consumables_pages';
import { checkoutMode, isPaymentsConfigured } from '@sudobility/payments';
import { CONSTANTS } from '@/config/constants';
import { getNetworkClient, readWorkspaceId } from '@/config/server';
import { authenticated } from '@/features/account/useAccountClients';
import { languageFor } from '@/i18n';

// Every platform's key at once; the payment layer uses the one for the
// running platform. Nothing is loaded until the store is first asked.
configureCreditPayments({
  keys: {
    ios: CONSTANTS.REVENUECAT_API_KEY_IOS,
    android: CONSTANTS.REVENUECAT_API_KEY_ANDROID,
    macos: CONSTANTS.REVENUECAT_API_KEY_MACOS,
    windows: CONSTANTS.REVENUECAT_API_KEY_WINDOWS,
  },
  // Windows opens its checkout on the web app.
  siteUrl: CONSTANTS.WEB_URL,
});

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

/** Whether this build sells credits: an API, and a key for this platform. */
export function hasCreditStore(): boolean {
  return Boolean(CONSTANTS.API_URL) && isPaymentsConfigured();
}

/**
 * Whether the purchase is made inside the app (the platform's own store
 * sheet), as opposed to continuing in the browser.
 */
export function hasNativeCreditStore(): boolean {
  return hasCreditStore() && checkoutMode() === 'in-app';
}

/** Whether buying opens the web app's checkout in the browser (Windows). */
export function creditCheckoutInBrowser(): boolean {
  return hasCreditStore() && checkoutMode() === 'browser';
}

/**
 * The shared credit adapter, with this app's rules for a purchase made in
 * the platform's store (`storePurchase: 'strict'`). They are the rules its
 * former store module kept, and the API confirms a checkout by them:
 *
 * - the package is bought from the offering that was shown, or not at all;
 * - the buyer is the account that pressed Buy, before and after the store
 *   sheet;
 * - the purchase is reported by the transaction the store returned for it,
 *   and refused while the store has returned none;
 * - a cancelled purchase is marked as one, so the prepared checkout is
 *   released.
 *
 * Where the checkout continues in the browser (Windows) the option does
 * nothing.
 */
export function createMusicCreditAdapter(): ConsumablesAdapter {
  return createCreditAdapter({
    storePurchase: 'strict',
    // Windows: the checkout route's language and the workspace bought for.
    language: () =>
      languageFor(i18next.resolvedLanguage ?? i18next.language ?? null, []),
    workspaceId: () => readWorkspaceId() ?? undefined,
  });
}

export function initializeCreditStore(getToken: () => Promise<string | null>) {
  if (!hasCreditStore() || isConsumablesInitialized()) return;
  initializeConsumables({
    adapter: createMusicCreditAdapter(),
    apiClient: new ConsumablesApiClient({
      baseUrl: CONSTANTS.API_URL,
      getEntityId: readWorkspaceId,
      entityHeaderName: 'X-Entity-Id',
      checkoutPath: '/checkout',
      networkClient: authenticated(getNetworkClient(), getToken),
    }),
  });
}

/**
 * The store's buyer is the signed-in app user. `consumables_client` hands
 * the id to the adapter, which signs the platform's store in or out.
 */
export function syncCreditStoreUser(userId?: string) {
  if (hasCreditStore()) {
    void setConsumablesUserId(userId).catch(() => {
      // The store sign-in is tried again when the user next asks to buy.
    });
  }
}
