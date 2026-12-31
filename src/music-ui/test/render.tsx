/**
 * The scaffolding a `@sudobility/music_ui` component test needs, in one place.
 * These are the library's own tests (they render React Native, so they run
 * under this app's jest rather than the library's vitest) and hold no app
 * composition: not the app's i18n, services or `MusicUiHost`. The app's own
 * tests use `@/test/render`.
 *
 * **The host carries nothing, and every text reads as its key.** That is what
 * the library's tests assert against: `t('editor.save')` answers
 * `editor.save`, and `t.exists(key)` is false until a test says otherwise
 * with `withHostStrings` (`./host-strings`). `MusicUiProvider` cannot be told
 * both through `texts` (a text passed there is a text the host has), so the
 * library's English defaults are rewritten to their keys, in place, when this
 * module loads — in this test file's own module registry — and the provider
 * is handed only what `withHostStrings` holds. A plural form reads as its
 * base key, as an i18n without the key answers.
 *
 * A `MockMusicPlayer` is registered so anything reading playback does not
 * throw, and a document is built straight from `createDocumentStore`.
 */
import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react-native';
import { PortalHost } from '@sudobility/components-rn';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createEmptyScore } from '@sudobility/music_types';
import { createDocumentStore } from '@sudobility/music_lib';
import {
  initializeMusicPlayer,
  getMusicPlayerIfInitialized,
} from '@sudobility/music_player/core';
import { MockMusicPlayer } from '@sudobility/music_player/mocks';
import { DEFAULT_MUSIC_TEXTS, MusicUiProvider } from '@sudobility/music_ui';
import type { MusicDocument } from '@/documents/document';
import { hostTexts } from './host-strings';

for (const [group, texts] of Object.entries(
  DEFAULT_MUSIC_TEXTS as Record<string, Record<string, string>>,
)) {
  for (const name of Object.keys(texts))
    texts[name] = `${group}.${name.replace(/_(zero|one|other)$/, '')}`;
}

let nextId = 0;

/** A document over an N-bar empty score. */
export function testDocument(
  options: { measures?: number; title?: string } = {},
): MusicDocument {
  const title = options.title ?? 'Test';
  nextId += 1;
  return {
    id: `test-${nextId}`,
    store: createDocumentStore({
      title,
      score: createEmptyScore({ title, measures: options.measures ?? 8 }),
    }),
  };
}

/** Renders in a host with no texts of its own and a mock player registered. */
export function renderWithApp(ui: ReactElement) {
  if (!getMusicPlayerIfInitialized())
    initializeMusicPlayer(new MockMusicPlayer());

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  // Read at each render of the wrapper: what `withHostStrings` holds now.
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MusicUiProvider texts={hostTexts()}>
        <PortalHost>{children}</PortalHost>
      </MusicUiProvider>
    </QueryClientProvider>
  );
  return render(ui, { wrapper });
}
