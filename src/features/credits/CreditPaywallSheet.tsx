/**
 * What a reader sees when a job is refused for want of credits.
 *
 * `POST /jobs` answers 402 when the balance is at or below zero, and that used
 * to arrive here as a string in the generation overlay — reading like a network
 * failure, which it is not. It is the one API refusal with an obvious remedy,
 * so it opens a way to the store rather than reporting a problem.
 *
 * **Where the platform has a store, it is the web's dialog.** The web mounts
 * `CreditPaywallDialog` from `@sudobility/consumables_pages` with the credit
 * packages in it, so the reader tops up where they were refused and is not
 * sent away from what they were doing. That package is one source for the web
 * and React Native, so iOS, Android and macOS mount the same dialog over the
 * same store the Credits screen sells from (`useNativeCreditStoreProps`), with
 * the web's two sentences; a purchase that goes through closes it.
 *
 * **Where there is no store in the app, it is a notice and a way there.**
 * Windows buys through the web checkout, which the Credits screen opens and
 * then re-reads the balance after; a build with no store key has nothing to
 * sell. Both say why the job was refused and offer the Credits screen, rather
 * than half-offer a purchase here.
 *
 * It deliberately does not retry the refused job. The job was discarded
 * server-side and the project it would have filled was deleted with it, so
 * re-submitting after a purchase would spend credits on something the reader
 * may no longer want.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { FormModal, Text } from '@sudobility/components-rn';
import { CreditPaywallDialog } from '@sudobility/consumables_pages';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/auth/AuthContext';
import { useNativeCreditStoreProps } from './CreditStore';
import { hasNativeCreditStore } from './credit-store-service';
import { useCreditBalance } from './useCreditBalance';

export type CreditPaywallSheetProps = {
  open: boolean;
  onClose: () => void;
  /**
   * Takes the reader to the Credits screen. Omitted where there is none. Not
   * offered where the store is in the dialog itself.
   */
  onOpenCredits?: () => void;
};

export function CreditPaywallSheet(props: CreditPaywallSheetProps) {
  /*
    Not until it is first wanted: each editor and each creation flow mounts
    one of these closed, and the store's hooks ask the platform for its
    packages and the server for the balance as soon as they mount. Kept
    mounted afterwards, so closing is the dialog's own.
  */
  const [wanted, setWanted] = useState(props.open);
  if (props.open && !wanted) setWanted(true);

  if (!hasNativeCreditStore()) return <CreditNotice {...props} />;
  return wanted ? <StorePaywall {...props} /> : null;
}

/** The web's paywall: the store, in a dialog titled with why it appeared. */
function StorePaywall({ open, onClose }: CreditPaywallSheetProps) {
  const { t } = useTranslation();
  const { user, getToken } = useAuth();
  const { balance } = useCreditBalance(getToken, user?.uid ?? null);
  const storeProps = useNativeCreditStoreProps({
    onPurchased: onClose,
    balance,
  });
  return (
    <CreditPaywallDialog
      {...storeProps}
      isOpen={open}
      onClose={onClose}
      labels={{
        ...storeProps.labels,
        // The only copy that is the dialog's own: why it appeared. The
        // store's own heading is suppressed inside it.
        paywallTitle: t('credits.outOfCreditsTitle'),
        paywallMessage: t('credits.outOfCreditsBody'),
        closeLabel: t('common.closeDialog'),
      }}
    />
  );
}

/** Why the job was refused, and the way to the Credits screen. */
function CreditNotice({
  open,
  onClose,
  onOpenCredits,
}: CreditPaywallSheetProps) {
  const { t } = useTranslation();
  return (
    <FormModal
      visible={open}
      title={t('credits.outOfCreditsTitle')}
      onClose={onClose}
      actions={[
        {
          label: t('common.cancel'),
          onPress: onClose,
          variant: 'ghost' as const,
        },
        ...(onOpenCredits
          ? [
              {
                label: t('credits.viewCredits'),
                onPress: () => {
                  onClose();
                  onOpenCredits();
                },
                variant: 'primary' as const,
              },
            ]
          : []),
      ]}
      closeAriaLabel={t('common.closeDialog')}
    >
      <View className="gap-2 p-1">
        <Text className="text-foreground text-base">
          {t('credits.outOfCreditsBody')}
        </Text>
        <Text className="text-muted-foreground text-sm">
          {t('credits.rate')}
        </Text>
      </View>
    </FormModal>
  );
}
