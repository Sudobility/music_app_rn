/**
 * Gives the test host a string, the way an app's locale would, and takes it
 * away again.
 *
 * Library tests run with a host that carries nothing — `t.exists(key)` is
 * false and every `t(key)` answers the key (see `./render`) — so a component
 * that asks `hostKey`/`hostHasKey` behaves as it does in an app that has not
 * added the web's string yet. A test of the *other* branch says what the host
 * carries for its duration.
 *
 * The host is `MusicUiProvider`'s `texts`, not an i18n instance: the strings
 * are kept here, by group, and `renderWithApp` hands the provider whatever is
 * here when it renders.
 *
 * A `.tsx` file though it draws nothing: `src/__architecture.test.ts` takes a
 * plain `.ts` module in this app for logic that belongs in a library, and
 * this is test scaffolding beside `render.tsx`.
 */
import type { MusicTextsOverride } from '@sudobility/music_ui';

let carried: Record<string, Record<string, string>> = {};

/** What the test host carries right now: `MusicUiProvider`'s `texts`. */
export function hostTexts(): MusicTextsOverride {
  return carried;
}

/** `inspector.tab.note` → group `inspector`, name `tab.note`. */
function split(key: string): [group: string, name: string] {
  const dot = key.indexOf('.');
  if (dot < 0) throw new Error(`"${key}" is not a <group>.<name> key`);
  return [key.slice(0, dot), key.slice(dot + 1)];
}

export function withHostStrings(strings: Record<string, string>): () => void {
  // A new object each time, so the provider sees that its texts changed.
  const next = Object.fromEntries(
    Object.entries(carried).map(([group, texts]) => [group, { ...texts }]),
  );
  for (const [key, value] of Object.entries(strings)) {
    const [group, name] = split(key);
    (next[group] ??= {})[name] = value;
  }
  carried = next;
  return () => {
    const remaining = Object.fromEntries(
      Object.entries(carried).map(([group, texts]) => [group, { ...texts }]),
    );
    for (const key of Object.keys(strings)) {
      const [group, name] = split(key);
      const texts = remaining[group];
      if (!texts) continue;
      delete texts[name];
      if (Object.keys(texts).length === 0) delete remaining[group];
    }
    carried = remaining;
  };
}
