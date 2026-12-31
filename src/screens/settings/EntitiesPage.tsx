import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@sudobility/components-rn';
import { useCurrentEntityOptional } from '@sudobility/entity_client';
import {
  EntityListPage,
  InvitationsPage,
  MembersManagementPage,
} from '@sudobility/entity_pages_rn';
import { usePendingAction } from '@sudobility/music_ui';
import { Spinner } from '@sudobility/ui/components';
import { useAuth } from '@/auth/AuthContext';
import { useEntityClient } from '@/features/account/useAccountClients';
import { ownsWorkspace, setActiveWorkspace } from '@/config/server';
import { creditPurchaseInProgress } from '@/features/credits/credit-store-service';
import { useDocumentList } from '@/documents/DocumentsContext';
import { ScreenScaffold, ServerUnavailable } from '../ScreenScaffold';

export type EntityDashboardSection = 'workspaces' | 'members' | 'invitations';

export function EntitiesPage({
  section = 'workspaces',
}: {
  section?: EntityDashboardSection;
}) {
  const { t } = useTranslation();
  const { user, getToken } = useAuth();
  const client = useEntityClient(getToken);
  const workspace = useCurrentEntityOptional();
  const list = useDocumentList();
  const pending = usePendingAction();
  const [switchFailure, setSwitchFailure] = useState<
    'save' | 'purchase' | null
  >(null);

  if (!user || !client || !workspace) {
    return (
      <ScreenScaffold>
        <ServerUnavailable />
      </ScreenScaffold>
    );
  }
  if (section === 'invitations') return <InvitationsPage client={client} />;
  if (section === 'members') {
    if (workspace.isLoading)
      return (
        <View className="items-center p-4">
          <Spinner />
        </View>
      );
    if (workspace.currentEntity) {
      return (
        <MembersManagementPage
          client={client}
          entity={workspace.currentEntity}
          currentUserId={user.uid}
        />
      );
    }
    return (
      <ScreenScaffold>
        <Text>{t('dashboard.workspaceUnavailable')}</Text>
      </ScreenScaffold>
    );
  }

  return (
    <View className="flex-1">
      {workspace.currentEntity ? (
        <Text className="text-foreground px-4 py-2">
          {t('dashboard.activeWorkspace', {
            name: workspace.currentEntity.displayName,
          })}
        </Text>
      ) : null}
      {switchFailure ? (
        <Text className="text-destructive px-4 py-2">
          {t(
            switchFailure === 'purchase'
              ? 'dashboard.workspaceCheckoutPending'
              : 'dashboard.workspaceSaveFailed',
          )}
        </Text>
      ) : null}
      {pending.pending ? <Spinner /> : null}
      <EntityListPage
        client={client}
        onSelectEntity={entity => {
          if (entity.id === workspace.currentEntityId || workspace.isLoading)
            return;
          void pending.run(async () => {
            setSwitchFailure(null);
            if (creditPurchaseInProgress()) {
              setSwitchFailure('purchase');
              return;
            }
            const cloudDocuments = () =>
              list.openDocuments.filter(
                document => document.store.getState().origin.kind === 'project',
              );
            const opened = cloudDocuments();
            try {
              await Promise.all(
                opened.map(document => document.store.getState().saveNow()),
              );
              if (!ownsWorkspace(user.uid, workspace.currentEntityId)) return;
              if (creditPurchaseInProgress()) {
                setSwitchFailure('purchase');
                return;
              }
              // A tab can be edited or opened by the other desktop window while saving.
              if (
                cloudDocuments().some(
                  document =>
                    !opened.includes(document) ||
                    document.store.getState().dirty,
                )
              ) {
                setSwitchFailure('save');
                return;
              }
              for (const document of opened) list.close(document.id);
              setActiveWorkspace(user.uid, entity.id);
              workspace.selectEntity(entity.entitySlug);
            } catch {
              setSwitchFailure('save');
            }
          });
        }}
      />
    </View>
  );
}
