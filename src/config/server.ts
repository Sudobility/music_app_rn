/**
 * The gateway to music_api, and the context its hooks want.
 *
 * Built lazily and cached: a build with no API configured never constructs one,
 * and `hasServer` in music_lib is what everything else asks before offering a
 * server-backed feature.
 */
import { useSyncExternalStore } from 'react';
import { MusicClient, workspaceNetwork } from '@sudobility/music_client';
import { RNNetworkClient } from '@sudobility/di_rn';
import { CONSTANTS } from '@/config/constants';

let client: MusicClient | null = null;
let network: RNNetworkClient | null = null;
let activeWorkspace: { userId: string; id: string } | null = null;
const listeners = new Set<() => void>();

function subscribeWorkspace(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setActiveWorkspace(userId: string | null, id: string | null) {
  if (
    (activeWorkspace?.userId ?? null) === userId &&
    (activeWorkspace?.id ?? null) === id
  )
    return;
  activeWorkspace = userId && id ? { userId, id } : null;
  listeners.forEach(listener => listener());
}

export function clearWorkspaceForOtherUser(userId: string | null) {
  if (activeWorkspace && activeWorkspace.userId !== userId)
    setActiveWorkspace(null, null);
}

export function ownsWorkspace(userId: string, workspaceId: string | null) {
  return (
    activeWorkspace?.userId === userId && activeWorkspace.id === workspaceId
  );
}

export function readWorkspaceId(): string | null {
  return activeWorkspace?.id ?? null;
}

export function useWorkspaceId(
  userId: string | null | undefined,
): string | null {
  return useSyncExternalStore(subscribeWorkspace, () =>
    activeWorkspace?.userId === userId ? (activeWorkspace?.id ?? null) : null,
  );
}

/** Hooks pin network and cache identity to the same workspace for each request. */
export function scopedNetwork(workspaceId: string | null) {
  const transport = getNetworkClient();
  return workspaceId
    ? workspaceNetwork(transport, () => workspaceId)
    : transport;
}

/** The shared network client — the one place this app makes an HTTP request. */
export function getNetworkClient(): RNNetworkClient {
  network ??= new RNNetworkClient();
  return network;
}

/**
 * The typed client, or null when this build has no API to talk to.
 *
 * Null rather than a throwing stub: "there is no server" is a state the store
 * models, and a client that existed but failed every call would be a worse
 * shape than one that is honestly absent.
 */
export function getMusicClient(): MusicClient | null {
  if (!CONSTANTS.API_URL) return null;
  client ??= new MusicClient(
    workspaceNetwork(getNetworkClient(), () => activeWorkspace?.id ?? null),
    CONSTANTS.API_URL,
  );
  return client;
}

/**
 * The hook context for a route that needs no identity.
 *
 * Deliberately does not go through `useServerContext`, which resolves a
 * Firebase token: a public route needs none, and reaching for one would make
 * every screen that shows public data depend on the auth stack — which it
 * does not, and which no test of such a screen should have to stand up.
 *
 * Null where there is no server at all, so the caller's query simply does not
 * run.
 */
export function publicServerContext(): {
  networkClient: RNNetworkClient;
  baseUrl: string;
  token: null;
} | null {
  if (!getMusicClient()) return null;
  return {
    networkClient: getNetworkClient(),
    baseUrl: CONSTANTS.API_URL,
    token: null,
  };
}

export function resetServer(): void {
  client = null;
  network = null;
  setActiveWorkspace(null, null);
}
