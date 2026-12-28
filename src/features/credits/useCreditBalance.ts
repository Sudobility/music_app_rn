import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { onConsumablesBalanceChange } from '@sudobility/consumables_client';
import { useConsumablesClient } from '@/features/account/useAccountClients';

export type CreditBalance = {
  balance: number | null;
  loading: boolean;
  refresh: () => void;
};

export function useCreditBalance(
  getToken: () => Promise<string | null>,
  userId: string | null,
): CreditBalance {
  const client = useConsumablesClient(getToken, userId);
  const [result, setResult] = useState<{
    client: typeof client;
    userId: string;
    balance: number | null;
    loading: boolean;
  }>();
  const sequence = useRef(0);
  const refresh = useCallback(() => {
    if (!client || !userId) return;
    const request = ++sequence.current;
    setResult(previous => ({
      client,
      userId,
      loading: true,
      balance:
        previous?.client === client && previous.userId === userId
          ? previous.balance
          : null,
    }));
    void client
      .getBalance()
      .then(
        response => response.balance,
        () => null,
      )
      .then(balance => {
        if (request === sequence.current)
          setResult({ client, userId, balance, loading: false });
      });
  }, [client, userId]);

  useEffect(() => {
    refresh();
    const unsubscribe = onConsumablesBalanceChange(refresh);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      sequence.current += 1;
      subscription.remove();
      unsubscribe();
    };
  }, [refresh]);

  const current =
    result?.client === client && result?.userId === userId ? result : undefined;
  return {
    balance: current?.balance ?? null,
    loading: current?.loading ?? false,
    refresh,
  };
}
