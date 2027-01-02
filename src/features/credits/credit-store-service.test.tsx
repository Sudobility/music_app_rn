/**
 * The credit store's wiring over the real payment layer
 * (`@sudobility/consumables_pages` → `@sudobility/payments`), with only the
 * store SDK stubbed. jest resolves the packages as an iOS build does.
 *
 * These are the rules the app's former store module kept, and which the API
 * confirms a checkout by: one configure, the buyer logged in and out, the
 * exact offering, the account that asked, the store's own transaction, and a
 * cancel reported as one.
 */
import { jest } from '@jest/globals';

type Async = (...args: unknown[]) => Promise<unknown>;

const creditsPackage = {
  identifier: '$rc_100',
  product: {
    identifier: 'com.moosiac.credits100',
    title: '100 credits',
    description: 'One hundred',
    price: 4.99,
    priceString: '$4.99',
    currencyCode: 'USD',
    productType: 'CONSUMABLE',
  },
};
const otherPackage = {
  identifier: '$rc_500',
  product: { ...creditsPackage.product, identifier: 'com.moosiac.credits500' },
};

const mockSdk = {
  isConfigured: jest.fn<Async>(async () => false),
  configure: jest.fn(),
  logIn: jest.fn<Async>(async () => ({})),
  logOut: jest.fn<Async>(async () => ({})),
  setAttributes: jest.fn<Async>(async () => undefined),
  setEmail: jest.fn<Async>(async () => undefined),
  addCustomerInfoUpdateListener: jest.fn(),
  removeCustomerInfoUpdateListener: jest.fn(),
  getOfferings: jest.fn<Async>(async () => ({
    all: {
      default: {
        identifier: 'default',
        metadata: null,
        availablePackages: [creditsPackage],
      },
      promo: {
        identifier: 'promo',
        metadata: null,
        availablePackages: [otherPackage],
      },
    },
    current: null,
  })),
  purchasePackage: jest.fn<Async>(),
  PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1' },
};

jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: mockSdk,
}));
jest.mock('@/config/constants', () => ({
  CONSTANTS: {
    API_URL: 'https://api.test',
    WEB_URL: 'https://moosiac.test',
    REVENUECAT_API_KEY_IOS: 'appl_ios',
    REVENUECAT_API_KEY_ANDROID: 'goog_android',
    REVENUECAT_API_KEY_MACOS: 'appl_macos',
    REVENUECAT_API_KEY_WINDOWS: 'rcb_windows',
  },
}));
jest.mock('@/config/server', () => ({
  getNetworkClient: () => ({}),
  readWorkspaceId: () => 'ws1',
}));
jest.mock('@/features/account/useAccountClients', () => ({
  authenticated: (client: unknown) => client,
}));
jest.mock('@/i18n', () => ({ languageFor: () => 'en' }));

const service =
  require('./credit-store-service') as typeof import('./credit-store-service');

/** The purchase result the store returns, with the customer's older purchase. */
const storeResult = (transactionIdentifier?: string) => ({
  productIdentifier: 'com.moosiac.credits100',
  ...(transactionIdentifier
    ? {
        transaction: {
          transactionIdentifier,
          productIdentifier: 'com.moosiac.credits100',
          purchaseDate: '2027-01-01T00:00:00Z',
        },
      }
    : {}),
  customerInfo: {
    entitlements: { active: {}, all: {} },
    nonSubscriptionTransactions: [
      {
        transactionIdentifier: 'an-older-purchase',
        productIdentifier: 'com.moosiac.credits100',
        purchaseDate: '2026-12-01T00:00:00Z',
      },
    ],
  },
});

const buy = { offeringId: 'default', packageId: '$rc_100' };

describe('the credit store on a platform with its own store', () => {
  // One adapter for the file, as the app has one for its lifetime.
  const adapter = service.createMusicCreditAdapter();

  beforeEach(async () => {
    await adapter.setUserId?.(undefined);
    for (const mock of Object.values(mockSdk)) {
      if (typeof mock === 'function') mock.mockClear();
    }
    mockSdk.purchasePackage.mockReset();
    mockSdk.logIn.mockImplementation(async () => ({}));
  });

  it('sells in the app, with the key of the platform it runs on', async () => {
    expect(service.hasCreditStore()).toBe(true);
    expect(service.hasNativeCreditStore()).toBe(true);
    expect(service.creditCheckoutInBrowser()).toBe(false);
    await adapter.getOfferings();
    // Configured once, without a user: the catalog reads signed out.
    expect(mockSdk.configure.mock.calls).toEqual([[{ apiKey: 'appl_ios' }]]);
    expect(mockSdk.logIn).not.toHaveBeenCalled();
  });

  it('reads the catalog with the ids and prices of the store', async () => {
    const { all } = await adapter.getOfferings();
    expect(all.default.identifier).toBe('default');
    expect(all.default.packages).toEqual([
      expect.objectContaining({
        packageId: '$rc_100',
        productId: 'com.moosiac.credits100',
        title: '100 credits',
        description: 'One hundred',
        price: 4.99,
        priceString: '$4.99',
        currencyCode: 'USD',
        // The API's approved amount is what is shown and granted.
        credits: 0,
      }),
    ]);
  });

  it('logs the buyer in and out, one change at a time', async () => {
    const order: string[] = [];
    mockSdk.logIn.mockImplementation(async id => {
      order.push(`in:${String(id)}:start`);
      await new Promise(resolve => setTimeout(resolve, 5));
      order.push(`in:${String(id)}:end`);
      return {};
    });
    mockSdk.logOut.mockImplementation(async () => {
      order.push('out');
      return {};
    });
    const first = adapter.setUserId?.('u1');
    const second = adapter.setUserId?.(undefined);
    await Promise.all([first, second]);
    await adapter.setUserId?.('u2');
    // No email is recorded: the app gives none.
    expect(mockSdk.setAttributes).not.toHaveBeenCalled();
    expect(mockSdk.setEmail).not.toHaveBeenCalled();
    // Never two identity changes at once.
    const started = order.indexOf('in:u2:start');
    expect(started).toBeGreaterThan(-1);
    expect(order.slice(0, started)).not.toContain('in:u1:start');
    for (let i = 0; i < order.length; i += 1) {
      if (order[i].endsWith(':start')) {
        expect(order[i + 1]).toBe(order[i].replace(':start', ':end'));
      }
    }
    mockSdk.logOut.mockImplementation(async () => ({}));
  });

  it('refuses to sell to nobody', async () => {
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'Sign in again before purchasing credits.',
    );
    expect(mockSdk.purchasePackage).not.toHaveBeenCalled();
  });

  it('buys the package of the offering shown, and reports the store’s own transaction', async () => {
    await adapter.setUserId?.('u1');
    expect(mockSdk.logIn).toHaveBeenCalledWith('u1');
    mockSdk.purchasePackage.mockResolvedValue(storeResult('store-txn-1'));
    await expect(adapter.purchase(buy)).resolves.toEqual({
      // Not the customer's last recorded purchase, and never a made-up id.
      transactionId: 'store-txn-1',
      productId: 'com.moosiac.credits100',
      credits: 0,
      priceCents: 499,
      currency: 'USD',
      source: 'apple',
    });
    expect(mockSdk.purchasePackage).toHaveBeenCalledWith(creditsPackage);
    // Still the one configure of the first test.
    expect(mockSdk.configure).not.toHaveBeenCalled();
  });

  it('does not look for the package in another offering', async () => {
    await adapter.setUserId?.('u1');
    await expect(
      adapter.purchase({ offeringId: 'default', packageId: '$rc_500' }),
    ).rejects.toThrow('This credit package is no longer available.');
    await expect(
      adapter.purchase({ offeringId: 'gone', packageId: '$rc_100' }),
    ).rejects.toThrow('This credit package is no longer available.');
    expect(mockSdk.purchasePackage).not.toHaveBeenCalled();
  });

  it('refuses a purchase the store has returned no transaction for', async () => {
    await adapter.setUserId?.('u1');
    mockSdk.purchasePackage.mockResolvedValue(storeResult());
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'The store has not confirmed this purchase yet.',
    );
  });

  it('refuses a purchase the store reports for another product', async () => {
    await adapter.setUserId?.('u1');
    mockSdk.purchasePackage.mockResolvedValue({
      ...storeResult('store-txn-2'),
      productIdentifier: 'com.moosiac.credits500',
    });
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'The store has not confirmed this purchase yet.',
    );
  });

  it('refuses when the account changed while the store sheet was up', async () => {
    await adapter.setUserId?.('u1');
    mockSdk.purchasePackage.mockImplementation(async () => {
      void adapter.setUserId?.('u2');
      return storeResult('store-txn-3');
    });
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'The purchasing account changed.',
    );
  });

  it('refuses when the account signed out while the store sheet was up', async () => {
    await adapter.setUserId?.('u1');
    mockSdk.purchasePackage.mockImplementation(async () => {
      void adapter.setUserId?.(undefined);
      return storeResult('store-txn-4');
    });
    await expect(adapter.purchase(buy)).rejects.toThrow(
      'The purchasing account changed.',
    );
  });

  it('tries a failed sign-in again before the purchase', async () => {
    mockSdk.logIn.mockRejectedValueOnce(new Error('offline'));
    await expect(adapter.setUserId?.('u1')).rejects.toThrow('offline');
    mockSdk.purchasePackage.mockResolvedValue(storeResult('store-txn-5'));
    await expect(adapter.purchase(buy)).resolves.toMatchObject({
      transactionId: 'store-txn-5',
    });
    expect(mockSdk.logIn).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the SDK’s own mark', { userCancelled: true }],
    ['the SDK’s error code', { code: '1' }],
    ['the former module’s code', { code: 'purchase_cancelled' }],
  ])('reports a cancel as a cancel (%s)', async (_name, marks) => {
    await adapter.setUserId?.('u1');
    mockSdk.purchasePackage.mockRejectedValue(
      Object.assign(new Error('Purchase was cancelled.'), marks),
    );
    // `consumables_client` releases the prepared checkout on this mark.
    await expect(adapter.purchase(buy)).rejects.toMatchObject({
      userCancelled: true,
    });
  });

  it('passes on the store’s own error for a purchase that failed', async () => {
    await adapter.setUserId?.('u1');
    const failure = Object.assign(new Error('Payment declined'), { code: '3' });
    mockSdk.purchasePackage.mockRejectedValue(failure);
    const caught = await adapter.purchase(buy).catch(error => error as Error);
    expect(caught).toBe(failure);
    expect((caught as { userCancelled?: boolean }).userCancelled).not.toBe(
      true,
    );
  });
});

describe('one purchase at a time', () => {
  it('drops a second purchase while one is under way', async () => {
    let finish: (value: string) => void = () => undefined;
    const first = service.runCreditPurchase(
      () => new Promise<string>(resolve => (finish = resolve)),
    );
    expect(service.creditPurchaseInProgress()).toBe(true);
    const second = jest.fn(async () => 'second');
    await expect(service.runCreditPurchase(second)).resolves.toBeUndefined();
    expect(second).not.toHaveBeenCalled();
    finish('first');
    await expect(first).resolves.toBe('first');
    expect(service.creditPurchaseInProgress()).toBe(false);
  });
});
