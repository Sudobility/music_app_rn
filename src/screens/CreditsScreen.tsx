import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Text } from '@sudobility/components-rn';
import { useCreditBalance } from '@/features/credits/useCreditBalance';
import { RedeemCouponForm } from './settings/RedeemCouponForm';
import { RequireSignIn } from '@sudobility/building_blocks_rn';
import { useAuth } from '@/auth/AuthContext';
import { getMusicClient } from '@/config/server';
import { ScreenScaffold, ServerUnavailable } from './ScreenScaffold';
import { SignInRequired } from '@/features/account/SignInRequired';
import { trackScreenView } from '@/analytics';
import { CreditStore } from '@/features/credits/CreditStore';

export function CreditsScreen() {
  useEffect(() => {
    trackScreenView('CreditsScreen');
  }, []);

  const { user } = useAuth();

  if (!getMusicClient()) {
    return (
      <ScreenScaffold>
        <ServerUnavailable />
      </ScreenScaffold>
    );
  }
  // The shared gate (building_blocks_rn `RequireSignIn`) does the signed-in
  // branching; signed out it shows this screen's own prompt, which embeds the
  // sign-in modal — so `signedOut` is the app's node, not the built-in notice.
  return (
    <RequireSignIn
      user={user}
      loading={false}
      signedOut={
        <ScreenScaffold>
          {/* Signing in here is in the way of the balance, not the point of
              the screen: it opens over it, and the balance shows once it is
              done. */}
          <SignInRequired />
        </ScreenScaffold>
      }
    >
      <CreditsBody />
    </RequireSignIn>
  );
}

function CreditsBody() {
  const { t } = useTranslation();
  const { user, getToken } = useAuth();
  const { balance, loading, refresh } = useCreditBalance(
    getToken,
    user?.uid ?? null,
  );

  return (
    <ScreenScaffold>
      {/*
        Unknown is not zero. A failed read shows as a dash rather than an empty
        wallet — reporting one as the other is what would make the app refuse
        work the server would have accepted.
      */}
      <View className="gap-1">
        <Text className="text-muted-foreground text-sm">
          {t('credits.balance')}
        </Text>
        <Text className="text-foreground text-2xl tabular-nums">
          {loading && balance === null ? '…' : (balance ?? '—')}
        </Text>
      </View>
      <Text className="text-foreground">{t('credits.rate')}</Text>
      <CreditStore onRefresh={refresh} />
      <RedeemCouponForm />
    </ScreenScaffold>
  );
}
