import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Text } from '@sudobility/components-rn';
import {
  useConsumableProducts,
  usePurchaseCredits,
} from '@sudobility/consumables_client';
import { CreditStorePage } from '@sudobility/consumables_pages_rn';
import { useAuth } from '@/auth/AuthContext';
import { useWorkspaceId } from '@/config/server';
import { CONSTANTS } from '@/config/constants';
import { languageFor } from '@/i18n';
import {
  hasNativeCreditStore,
  runCreditPurchase,
} from './credit-store-service';

type CreditStoreProps = {
  onRefresh: () => void;
};

/** Paid credits use the platform store. Windows opens the existing secured checkout. */
export function CreditStore(props: CreditStoreProps) {
  if (Platform.OS === 'windows') return <WindowsCreditStore {...props} />;
  if (hasNativeCreditStore()) return <NativeCreditStore />;
  return <UnavailableCreditStore />;
}

function NativeCreditStore() {
  const { t } = useTranslation();
  const products = useConsumableProducts('');
  const purchase = usePurchaseCredits();
  return (
    <CreditStorePage
      isAuthenticated
      balance={null}
      packages={products.packages}
      isLoading={products.isLoading}
      isPurchasing={purchase.isPurchasing}
      error={purchase.error?.message ?? products.error?.message ?? null}
      onLoginClick={() => undefined}
      onPurchase={async packageId => {
        const selected = products.packages.find(
          pkg => pkg.packageId === packageId,
        );
        if (!selected?.offeringId) return;
        const offeringId = selected.offeringId;
        await runCreditPurchase(() =>
          purchase.purchase(
            selected.storePackageId ?? selected.packageId,
            offeringId,
          ),
        );
      }}
      labels={{
        title: '',
        currentBalanceLabel: t('credits.balance'),
        creditsUnit: t('credits.unit'),
        purchaseButton: t('credits.buy'),
        purchasingButton: t('credits.buying'),
        noProducts: t('credits.noPackages'),
        errorTitle: t('credits.errorTitle'),
        loginRequired: t('importAudio.signInRequired'),
        loginButton: t('nav.signIn'),
      }}
      formatters={{
        formatCredits: count => count.toLocaleString(),
        getPackageDescription: () => t('credits.packageDescription'),
      }}
    />
  );
}

function WindowsCreditStore({ onRefresh }: CreditStoreProps) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const workspaceId = useWorkspaceId(user?.uid);
  const [failed, setFailed] = useState(false);
  return (
    <View className="gap-2">
      <Button
        onPress={() => {
          setFailed(false);
          const lang = languageFor(i18n.resolvedLanguage ?? null, []);
          try {
            const base = new URL(CONSTANTS.WEB_URL);
            const local =
              __DEV__ &&
              base.hostname === 'localhost' &&
              base.protocol === 'http:';
            if (base.protocol !== 'https:' && !local) {
              setFailed(true);
              return;
            }
            const checkoutUrl = `${CONSTANTS.WEB_URL.replace(/\/+$/, '')}/${lang}/credits`;
            const workspace = workspaceId
              ? `?workspace=${encodeURIComponent(workspaceId)}`
              : '';
            void Linking.openURL(checkoutUrl + workspace).catch(() =>
              setFailed(true),
            );
          } catch {
            setFailed(true);
          }
        }}
      >
        {t('credits.openCheckout')}
      </Button>
      <Text className="text-muted-foreground">
        {t('credits.checkoutAccount')}
      </Text>
      <Button variant="outline" onPress={onRefresh}>
        {t('credits.refreshBalance')}
      </Button>
      {failed ? (
        <Text className="text-destructive">
          {t('credits.checkoutUnavailable')}
        </Text>
      ) : null}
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
