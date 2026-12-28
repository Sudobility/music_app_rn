import { useLayoutEffect, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CurrentEntityProvider,
  EntityUserProvider,
  useCurrentEntity,
} from '@sudobility/entity_client';
import { useAuth } from '@/auth/AuthContext';
import { CONSTANTS } from '@/config/constants';
import { setActiveWorkspace } from '@/config/server';
import { useEntityClient } from './useAccountClients';

function WorkspaceRequests({
  userId,
  children,
}: {
  userId: string | null;
  children: ReactNode;
}) {
  const { currentEntityId } = useCurrentEntity();
  useLayoutEffect(() => {
    setActiveWorkspace(userId, currentEntityId);
  }, [userId, currentEntityId]);
  useLayoutEffect(() => () => setActiveWorkspace(null, null), []);
  return <>{children}</>;
}

export function EntityUserScope({ children }: { children: ReactNode }) {
  const { user, getToken } = useAuth();
  const client = useEntityClient(getToken);
  if (!CONSTANTS.SHOW_ENTITIES || !client) {
    return (
      <EntityUserProvider userId={user?.uid ?? null}>
        {children}
      </EntityUserProvider>
    );
  }
  return (
    <CurrentEntityProvider
      client={client}
      user={user}
      selectionStorage={AsyncStorage}
    >
      <WorkspaceRequests userId={user?.uid ?? null}>
        {children}
      </WorkspaceRequests>
    </CurrentEntityProvider>
  );
}
