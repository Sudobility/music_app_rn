/**
 * The credit store on Windows, over the real payment layer with its Windows
 * store in place of the one jest resolves (an iOS build's): the catalog
 * through the web SDK, the purchase in the browser on the web app's checkout
 * route, with the workspace in the URL.
 *
 * `jest.config.windows.js` does not exist here and a Windows runtime is not
 * available to jest, so the Windows store is put in place through the payment
 * layer's test entry (`@sudobility/payments/testing`).
 */
import { jest } from '@jest/globals';
import { AppState, Linking } from 'react-native';

type Async = (...args: unknown[]) => Promise<unknown>;

let mockWorkspace: string | null = 'ws 1';
let mockLanguage = 'zh-hant';

const mockInstance = {
  getOfferings: jest.fn<Async>(async () => ({
    all: {
      default: {
        identifier: 'default',
        metadata: null,
        availablePackages: [
          {
            identifier: '$rc_100',
            webBillingProduct: {
              identifier: 'credits100',
              title: '100 credits',
              description: null,
              currentPrice: {
                amountMicros: 4_990_000,
                currency: 'USD',
                formattedPrice: '$4.99',
              },
              productType: 'consumable',
            },
          },
        ],
      },
    },
    current: null,
  })),
  purchase: jest.fn<Async>(),
  setAttributes: jest.fn<Async>(async () => undefined),
  close: jest.fn(),
};
const mockConfigure = jest.fn(
  (_options: { apiKey: string; appUserId: string }) => mockInstance,
);

const mockWebSdk = {
  Purchases: {
    configure: mockConfigure,
    generateRevenueCatAnonymousAppUserId: () => '$RCAnonymousID:test',
  },
};
jest.mock('react-native-purchases', () => {
  throw new Error('the store SDK is not part of a Windows build');
});
jest.mock('@/config/constants', () => ({
  CONSTANTS: {
    API_URL: 'https://api.test',
    WEB_URL: 'https://moosiac.test/',
    REVENUECAT_API_KEY_IOS: 'appl_ios',
    REVENUECAT_API_KEY_ANDROID: 'goog_android',
    REVENUECAT_API_KEY_MACOS: 'appl_macos',
    REVENUECAT_API_KEY_WINDOWS: 'rcb_windows',
  },
}));
jest.mock('@/config/server', () => ({
  getNetworkClient: () => ({}),
  readWorkspaceId: () => mockWorkspace,
}));
jest.mock('@/features/account/useAccountClients', () => ({
  authenticated: (client: unknown) => client,
}));
jest.mock('@/i18n', () => ({ languageFor: () => mockLanguage }));

/*
  The Windows store, built by the payment layer's own test entry the way its
  `store.windows.ts` builds it (Web Billing, `Linking.openURL`, `AppState`),
  over the web SDK above: that file's `import()` cannot run under jest, which
  has no dynamic import without `--experimental-vm-modules`. Put in place
  before the service configures payments.
*/
const { installPaymentsTestStore } =
  require('@sudobility/payments/testing') as typeof import('@sudobility/payments/testing');
installPaymentsTestStore({
  platform: 'windows',
  sdk: mockWebSdk,
  Linking,
  AppState,
});

const service =
  require('./credit-store-service') as typeof import('./credit-store-service');
const { creditPurchaseFeedback } =
  require('@sudobility/consumables_pages') as typeof import('@sudobility/consumables_pages');

const buy = { offeringId: 'default', packageId: '$rc_100' };

describe('the credit store on Windows', () => {
  const adapter = service.createMusicCreditAdapter();
  const openURL = jest.spyOn(Linking, 'openURL');

  beforeEach(() => {
    mockWorkspace = 'ws 1';
    mockLanguage = 'zh-hant';
    openURL.mockReset();
    openURL.mockResolvedValue(undefined);
    mockConfigure.mockClear();
    mockInstance.purchase.mockClear();
  });

  it('sells, but not inside the app', () => {
    expect(service.hasCreditStore()).toBe(true);
    expect(service.hasNativeCreditStore()).toBe(false);
    expect(service.creditCheckoutInBrowser()).toBe(true);
  });

  it('reads the catalog through Web Billing with the Windows key', async () => {
    const { all } = await adapter.getOfferings();
    expect(mockConfigure).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'rcb_windows' }),
    );
    expect(all.default.packages).toEqual([
      expect.objectContaining({
        packageId: '$rc_100',
        productId: 'credits100',
        priceString: '$4.99',
      }),
    ]);
  });

  it('opens the web checkout with the language, the workspace and the item', async () => {
    const error = await adapter.purchase(buy).catch(caught => caught as Error);
    expect(openURL).toHaveBeenCalledWith(
      'https://moosiac.test/zh-hant/checkout?kind=credits&workspace=ws%201&package=%24rc_100&offering=default',
    );
    // Nothing is bought in the app: the web SDK's own purchase is never asked.
    expect(mockInstance.purchase).not.toHaveBeenCalled();
    // `consumables_client` releases the checkout it prepared on this mark.
    expect(error).toMatchObject({ userCancelled: true, checkoutOpened: true });
    // The page shows it as a notice in the app's words, not as an error.
    expect(
      creditPurchaseFeedback(error, { checkoutOpened: 'Opened.' }),
    ).toEqual({ notice: 'Opened.', error: null });
  });

  it('leaves the workspace out when there is none', async () => {
    mockWorkspace = null;
    mockLanguage = 'en';
    await adapter.purchase(buy).catch(() => undefined);
    expect(openURL).toHaveBeenCalledWith(
      'https://moosiac.test/en/checkout?kind=credits&package=%24rc_100&offering=default',
    );
  });

  it('says so when the browser cannot be opened', async () => {
    openURL.mockRejectedValue(new Error('no browser'));
    const error = await adapter.purchase(buy).catch(caught => caught as Error);
    expect(error).toMatchObject({
      userCancelled: true,
      checkoutOpened: false,
      checkoutOpenFailed: true,
    });
    expect(
      creditPurchaseFeedback(error, {
        checkoutOpenFailed: 'Could not open the credit store.',
      }),
    ).toEqual({ notice: null, error: 'Could not open the credit store.' });
  });

  it('makes the signed-in user the Web Billing customer', async () => {
    await adapter.setUserId?.('u1');
    expect(mockConfigure).toHaveBeenLastCalledWith({
      apiKey: 'rcb_windows',
      appUserId: 'u1',
    });
  });

  it('hears the app become active again after the checkout opened', async () => {
    const listen = jest.spyOn(AppState, 'addEventListener');
    await adapter.purchase(buy).catch(() => undefined);
    // The payment layer's own watcher: the app has none for purchases.
    expect(listen).toHaveBeenCalledWith('change', expect.any(Function));
  });
});
