/**
 * What the Credits screen sells with.
 *
 * One store page everywhere. Where the checkout continues in the browser
 * (Windows) a purchase that "failed" because the browser took over is a
 * notice, and the screen keeps its account hint and its Refresh button; a
 * build with no key for its platform says it sells nothing.
 */
import { jest } from '@jest/globals';
import { act, fireEvent } from '@testing-library/react-native';
import { renderWithApp } from '@/test/render';

let mockHasStore = true;
let mockInBrowser = false;
let mockPurchaseError: Error | null = null;
const mockPurchase =
  jest.fn<(packageId: string, offeringId: string) => Promise<boolean>>();

jest.mock('./credit-store-service', () => ({
  hasCreditStore: () => mockHasStore,
  creditCheckoutInBrowser: () => mockHasStore && mockInBrowser,
  runCreditPurchase: <T,>(purchase: () => Promise<T>) => purchase(),
}));
jest.mock('@sudobility/consumables_client', () => ({
  useConsumableProducts: () => ({
    packages: [
      {
        packageId: 'default::$rc_100',
        storePackageId: '$rc_100',
        offeringId: 'default',
        productId: 'com.moosiac.credits100',
        credits: 100,
        priceString: '$4.99',
      },
    ],
    isLoading: false,
    error: null,
  }),
  usePurchaseCredits: () => ({
    purchase: mockPurchase,
    isPurchasing: false,
    error: mockPurchaseError,
  }),
}));

const { CreditStore } =
  require('./CreditStore') as typeof import('./CreditStore');

/** What the shared adapter rejects with once the browser has the checkout. */
const checkoutOpened = () =>
  Object.assign(new Error('Checkout opened in your browser.'), {
    userCancelled: true,
    checkoutOpened: true,
    url: 'https://moosiac.test/en/checkout?kind=credits',
    localized: false,
  });
const checkoutOpenFailed = () =>
  Object.assign(new Error('Could not open the checkout in the browser'), {
    userCancelled: true,
    checkoutOpened: false,
    checkoutOpenFailed: true,
    url: 'https://moosiac.test/en/checkout?kind=credits',
    localized: false,
  });

beforeEach(() => {
  mockHasStore = true;
  mockInBrowser = false;
  mockPurchaseError = null;
  mockPurchase.mockReset();
});

describe('CreditStore where the platform has its own store', () => {
  it('sells the packages, with no browser hint and no Refresh button', async () => {
    mockPurchase.mockResolvedValue(true);
    const view = renderWithApp(<CreditStore onRefresh={() => {}} />);
    expect(view.getByText('$4.99')).toBeTruthy();
    expect(view.queryByText('Refresh balance')).toBeNull();
    expect(
      view.queryByText('Use the same Moosiac account in your browser.'),
    ).toBeNull();
    await act(async () => {
      fireEvent.press(view.getByText('Buy'));
    });
    expect(mockPurchase).toHaveBeenCalledWith('$rc_100', 'default');
  });

  it('shows a failed purchase as an error', () => {
    mockPurchaseError = new Error('Payment declined');
    const view = renderWithApp(<CreditStore onRefresh={() => {}} />);
    expect(view.getByText('Payment declined')).toBeTruthy();
    expect(view.getByText('Something went wrong')).toBeTruthy();
  });
});

describe('CreditStore where the checkout continues in the browser', () => {
  beforeEach(() => {
    mockInBrowser = true;
  });

  it('sells the same packages, says which account to use, and refreshes', async () => {
    mockPurchase.mockResolvedValue(false);
    const onRefresh = jest.fn();
    const view = renderWithApp(<CreditStore onRefresh={onRefresh} />);
    expect(view.getByText('$4.99')).toBeTruthy();
    expect(
      view.getByText('Use the same Moosiac account in your browser.'),
    ).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByText('Buy'));
    });
    expect(mockPurchase).toHaveBeenCalledWith('$rc_100', 'default');
    fireEvent.press(view.getByText('Refresh balance'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('says the store opened in the browser, as a notice and not an error', () => {
    mockPurchaseError = checkoutOpened();
    const view = renderWithApp(<CreditStore onRefresh={() => {}} />);
    expect(
      view.getByText(/The credit store opened in your browser\./),
    ).toBeTruthy();
    expect(view.queryByText('Something went wrong')).toBeNull();
    expect(view.queryByText('Checkout opened in your browser.')).toBeNull();
  });

  it('says so, in the app’s words, when the browser could not be opened', () => {
    mockPurchaseError = checkoutOpenFailed();
    const view = renderWithApp(<CreditStore onRefresh={() => {}} />);
    expect(view.getByText('Could not open the credit store.')).toBeTruthy();
  });
});

describe('CreditStore in a build with no key for its platform', () => {
  it('says credits cannot be bought here', () => {
    mockHasStore = false;
    const view = renderWithApp(<CreditStore onRefresh={() => {}} />);
    expect(
      view.getByText('Credit purchases are unavailable in this build.'),
    ).toBeTruthy();
    expect(view.queryByText('Buy')).toBeNull();
  });
});
