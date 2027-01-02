/**
 * What a refusal for want of credits shows.
 *
 * Where the app has a store (iOS, Android, macOS) it is the web's paywall:
 * `CreditPaywallDialog` of `@sudobility/consumables_pages`, with the packages
 * in it. Where it has none (Windows, a build with no store key) it is a
 * notice and the way to the Credits screen.
 */
import { jest } from '@jest/globals';
import { act, fireEvent } from '@testing-library/react-native';
import { renderWithApp } from '@/test/render';

let mockHasStore = false;
const mockPurchase =
  jest.fn<(packageId: string, offeringId: string) => Promise<boolean>>();
const mockPackages = [
  {
    packageId: 'credits_100',
    storePackageId: '$rc_100',
    offeringId: 'default',
    productId: 'com.moosiac.credits100',
    credits: 100,
    priceString: '$4.99',
  },
];
let mockProductsRequested = 0;

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1' }, getToken: async () => 'token' }),
}));
jest.mock('./credit-store-service', () => ({
  hasNativeCreditStore: () => mockHasStore,
  runCreditPurchase: <T,>(purchase: () => Promise<T>) => purchase(),
}));
jest.mock('./useCreditBalance', () => ({
  useCreditBalance: () => ({ balance: 0, loading: false, refresh: () => {} }),
}));
jest.mock('@/config/server', () => ({
  useWorkspaceId: () => null,
}));
jest.mock('@sudobility/consumables_client', () => ({
  useConsumableProducts: () => {
    mockProductsRequested += 1;
    return { packages: mockPackages, isLoading: false, error: null };
  },
  usePurchaseCredits: () => ({
    purchase: mockPurchase,
    isPurchasing: false,
    error: null,
  }),
}));

const { CreditPaywallSheet } =
  require('./CreditPaywallSheet') as typeof import('./CreditPaywallSheet');

beforeEach(() => {
  mockHasStore = false;
  mockProductsRequested = 0;
  mockPurchase.mockReset();
});

describe('CreditPaywallSheet with the platform store', () => {
  beforeEach(() => {
    mockHasStore = true;
  });

  it('says why it appeared and offers the packages, as the web does', () => {
    const view = renderWithApp(
      <CreditPaywallSheet open onClose={() => {}} onOpenCredits={() => {}} />,
    );
    expect(view.getByText('Out of credits')).toBeTruthy();
    expect(
      view.getByText(/nothing you were working on has been lost/i),
    ).toBeTruthy();
    expect(view.getByText('100')).toBeTruthy();
    expect(view.getByText('$4.99')).toBeTruthy();
    expect(view.getByText('Buy')).toBeTruthy();
    // The store is here, so there is no trip to the Credits screen.
    expect(view.queryByText('View credits')).toBeNull();
  });

  it('buys the package by its store id and offering, then closes', async () => {
    mockPurchase.mockResolvedValue(true);
    const onClose = jest.fn();
    const view = renderWithApp(<CreditPaywallSheet open onClose={onClose} />);
    await act(async () => {
      fireEvent.press(view.getByText('Buy'));
    });
    expect(mockPurchase).toHaveBeenCalledWith('$rc_100', 'default');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open when the purchase did not go through', async () => {
    mockPurchase.mockResolvedValue(false);
    const onClose = jest.fn();
    const view = renderWithApp(<CreditPaywallSheet open onClose={onClose} />);
    await act(async () => {
      fireEvent.press(view.getByText('Buy'));
    });
    expect(mockPurchase).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks the store for nothing until it is first opened', () => {
    const view = renderWithApp(
      <CreditPaywallSheet open={false} onClose={() => {}} />,
    );
    expect(mockProductsRequested).toBe(0);
    expect(view.queryByText('Out of credits')).toBeNull();
    view.rerender(<CreditPaywallSheet open onClose={() => {}} />);
    expect(mockProductsRequested).toBeGreaterThan(0);
    expect(view.getByText('Out of credits')).toBeTruthy();
  });
});

describe('CreditPaywallSheet with no store in the app', () => {
  it('says why, sells nothing, and offers the Credits screen', () => {
    const onClose = jest.fn();
    const onOpenCredits = jest.fn();
    const view = renderWithApp(
      <CreditPaywallSheet
        open
        onClose={onClose}
        onOpenCredits={onOpenCredits}
      />,
    );
    expect(view.getByText('Out of credits')).toBeTruthy();
    expect(
      view.getByText(/nothing you were working on has been lost/i),
    ).toBeTruthy();
    expect(view.queryByText('Buy')).toBeNull();
    expect(mockProductsRequested).toBe(0);
    fireEvent.press(view.getByText('View credits'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenCredits).toHaveBeenCalledTimes(1);
  });

  it('offers no way to a Credits screen that is not there', () => {
    const view = renderWithApp(<CreditPaywallSheet open onClose={() => {}} />);
    expect(view.queryByText('View credits')).toBeNull();
  });
});
