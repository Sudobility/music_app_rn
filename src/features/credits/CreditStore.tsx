import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from '@sudobility/components-rn';
import {
  useConsumableProducts,
  usePurchaseCredits,
} from '@sudobility/consumables_client';
import {
  CREDIT_CHECKOUT_OPENED_TEXT,
  CreditStorePage,
} from '@sudobility/consumables_pages';
import type { CreditStorePageProps } from '@sudobility/consumables_pages';
import {
  creditCheckoutInBrowser,
  hasCreditStore,
  runCreditPurchase,
} from './credit-store-service';

type CreditStoreProps = {
  onRefresh: () => void;
};

/**
 * Paid credits, from the platform's store. The packages and the Buy button
 * are the same everywhere; where the checkout continues in the browser
 * (Windows) the page says so, and the balance can be read again by hand.
 */
export function CreditStore(props: CreditStoreProps) {
  if (!hasCreditStore()) return <UnavailableCreditStore />;
  if (creditCheckoutInBrowser())
    return <BrowserCheckoutCreditStore {...props} />;
  return <NativeCreditStore />;
}

export type CreditStorePropsOptions = {
  /** After a purchase that went through; not after one that was cancelled. */
  onPurchased?: () => void;
  /** Shown above the packages; null where the screen shows its own. */
  balance?: number | null;
};

/**
 * The platform store (RevenueCat) as the props of the shared store page: the
 * packages on sale, the purchase, and the words. The Credits screen and the
 * paywall both draw from this, so a package costs the same wherever it is
 * offered.
 */
export function useNativeCreditStoreProps({
  onPurchased,
  balance = null,
}: CreditStorePropsOptions = {}): CreditStorePageProps {
  const { t } = useTranslation();
  const products = useConsumableProducts('');
  const purchase = usePurchaseCredits();
  return {
    isAuthenticated: true,
    balance,
    packages: products.packages,
    isLoading: products.isLoading,
    isPurchasing: purchase.isPurchasing,
    // The page says a refused purchase: a notice where the checkout went on
    // in the browser (Windows), an error otherwise.
    purchaseError: purchase.error,
    error: products.error?.message ?? null,
    onLoginClick: () => undefined,
    onPurchase: async packageId => {
      const selected = products.packages.find(
        pkg => pkg.packageId === packageId,
      );
      if (!selected?.offeringId) return;
      const offeringId = selected.offeringId;
      const purchased = await runCreditPurchase(() =>
        purchase.purchase(
          selected.storePackageId ?? selected.packageId,
          offeringId,
        ),
      );
      if (purchased) onPurchased?.();
    },
    labels: {
      title: '',
      currentBalanceLabel: t('credits.balance'),
      creditsUnit: t('credits.unit'),
      purchaseButton: t('credits.buy'),
      purchasingButton: t('credits.buying'),
      noProducts: t('credits.noPackages'),
      errorTitle: t('credits.errorTitle'),
      loginRequired: t('importAudio.signInRequired'),
      loginButton: t('nav.signIn'),
      checkoutOpened: t('credits.checkoutOpened', {
        defaultValue: CREDIT_CHECKOUT_OPENED_TEXT,
      }),
      checkoutOpenFailed: t('credits.checkoutUnavailable'),
    },
    formatters: {
      formatCredits: count => count.toLocaleString(),
      getPackageDescription: () => t('credits.packageDescription'),
    },
  };
}

function NativeCreditStore() {
  return <CreditStorePage {...useNativeCreditStoreProps()} />;
}

/**
 * The store where buying opens the web app's checkout in the browser: the
 * same packages, then which account to use there, and a way to read the
 * balance again once the purchase is made.
 */
function BrowserCheckoutCreditStore({ onRefresh }: CreditStoreProps) {
  const { t } = useTranslation();
  return (
    <View className="gap-2">
      <CreditStorePage {...useNativeCreditStoreProps()} />
      <Text className="text-muted-foreground">
        {t('credits.checkoutAccount')}
      </Text>
      <Button variant="outline" onPress={onRefresh}>
        {t('credits.refreshBalance')}
      </Button>
    </View>
  );
}

function UnavailableCreditStore() {
  const { t } = useTranslation();
  return (
    <Text className="text-muted-foreground">
      {t('credits.storeUnavailable')}
    </Text>
  );
}
