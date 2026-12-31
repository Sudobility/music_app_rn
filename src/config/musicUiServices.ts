/**
 * This app's platform services for `@sudobility/music_ui`.
 *
 * The library is one source for web and React Native and holds no React
 * Native code; what its components need from the platform is registered
 * here once (`setMusicServices`), at module load, before anything renders.
 * Imported for its side effect by `./musicUi.tsx`.
 */
import {
  Alert,
  Appearance,
  AppState,
  NativeModules,
  Platform,
  TextInput,
} from 'react-native';
import {
  setFileServices,
  setMenuPresenter,
  useFormFactor,
} from '@sudobility/components-rn';
import { swissTheme } from '@sudobility/design/themes';
import { groovePreviewSchedule } from '@sudobility/music_lib';
import type { GroovePreview } from '@sudobility/music_lib';
import { getMusicPlayerIfInitialized } from '@sudobility/music_player/core';
import {
  outputDevices,
  selectedOutputDevice,
  setOutputDevice,
} from '@sudobility/music_synth_rn';
import {
  hslTripleToHex,
  setMusicServices,
  type AudioOutputs,
  type Ink,
  type StartGrooveAudition,
} from '@sudobility/music_ui';
import { createFilePicker } from '@/documents/file-picker';
import { createImportSource } from '@/documents/rn-storage';
import { getAppServices } from './initialize';

/**
 * Theme ink as hex. `currentColor` is an SVG idea `react-native-svg` does
 * not resolve, and a colour class on a prebuilt icon is dropped, so every
 * glyph is handed a literal colour: read from the same `swissTheme` tokens
 * the app's theme variables are made from, so there is one statement of what
 * "foreground" is. The tokens are HSL triples (`0 0% 0%`), which
 * react-native-svg will not parse.
 */
function resolveInk(mode: 'light' | 'dark'): Ink {
  const tokens = mode === 'dark' ? swissTheme.dark : swissTheme.light;
  return {
    foreground: hslTripleToHex(tokens.foreground),
    onPrimary: hslTripleToHex(tokens.primaryForeground),
    muted: hslTripleToHex(tokens.mutedForeground),
    primary: hslTripleToHex(tokens.primary),
    border: hslTripleToHex(tokens.border),
  };
}
const INKS: Record<'light' | 'dark', Ink> = {
  light: resolveInk('light'),
  dark: resolveInk('dark'),
};

/**
 * The desktop synths route to a chosen CoreAudio (macOS) or WASAPI (Windows)
 * output. A phone's synth cannot be routed.
 */
const audioOutputs: AudioOutputs = {
  supported: () => Platform.OS === 'macos' || Platform.OS === 'windows',
  list: async () =>
    (await outputDevices()).map(device =>
      device.id === 'default' ? { ...device, isDefault: true } : device,
    ),
  selected: () => selectedOutputDevice(),
  select: id => setOutputDevice(id),
  canChoose: () => false,
  choose: async () => null,
  // The synth's list is read when the menu opens; it reports no changes.
  onDevicesChange: () => () => undefined,
  reportFailure: (title, message) => Alert.alert(title, message),
};

type AuditionPlayer = {
  noteOn(midi: number, program: number, isPercussion: boolean): void;
  noteOff(midi: number): void;
};

/** Plays the groove on `player`; answers the function that stops it. */
export function playGroovePreview(
  player: AuditionPlayer,
  groove: GroovePreview,
  program: number,
  bpm: number,
  onFinish: () => void,
): () => void {
  const { hits, durationMs, noteLengthMs } = groovePreviewSchedule(groove, bpm);
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const sounding = new Set<number>();
  for (const { midi, atMs } of hits) {
    timers.push(
      setTimeout(() => {
        sounding.add(midi);
        player.noteOn(midi, program, true);
        timers.push(
          setTimeout(() => {
            player.noteOff(midi);
            sounding.delete(midi);
          }, noteLengthMs),
        );
      }, atMs),
    );
  }
  timers.push(setTimeout(onFinish, durationMs + 80));

  return () => {
    for (const timer of timers) clearTimeout(timer);
    for (const midi of sounding) player.noteOff(midi);
    sounding.clear();
  };
}

/** The groove audition: the app's music player, on the score's kit. */
const startGrooveAudition: StartGrooveAudition = (
  groove,
  { program, bpm, onFinish },
) => {
  const player = getMusicPlayerIfInitialized();
  if (!player) throw new Error('No music player to audition a groove on');
  let cancelled = false;
  let stop: (() => void) | null = null;
  // The native backend may still be loading its soundfont on the first tap:
  // the two-bar clock starts after it has prepared.
  const ready = Promise.resolve(player.prepare()).then(() => {
    if (cancelled) return;
    stop = playGroovePreview(player, groove, program, bpm, () => {
      stop = null;
      onFinish();
    });
  });
  return {
    ready,
    cancel: () => {
      cancelled = true;
      stop?.();
      stop = null;
    },
  };
};

setMusicServices({
  resolveInk: mode => INKS[mode],
  appearance: {
    getSystemColorScheme: () =>
      Appearance.getColorScheme() === 'dark' ? 'dark' : 'light',
    subscribeSystemColorScheme: onChange => {
      const subscription = Appearance.addChangeListener(onChange);
      return () => subscription.remove();
    },
    // The score never animated a scroll on React Native: nothing to reduce.
    prefersReducedMotion: () => false,
  },
  useFormFactor,
  // `inactive` counts as background deliberately: on iOS that is the
  // app-switcher card and a phone call banner, where nobody reads a score.
  foreground: {
    isForeground: () => AppState.currentState === 'active',
    subscribe: onForeground => {
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') onForeground();
      });
      return () => subscription.remove();
    },
  },
  audioOutputs,
  startGrooveAudition,
  textInputFocused: () => {
    try {
      return TextInput.State.currentlyFocusedInput() != null;
    } catch {
      return false;
    }
  },
});

/*
  The design system's file services (`pickFile` / `saveFile` of
  `@sudobility/ui/components`), which the library's shared import flows
  (`FileImportModal`, `MidiFileImportWizard`) call. React Native has no
  default for either: both are the modules this app already uses.

  - `pickFile` is the document picker behind every import here
    (`createFilePicker`: the system picker, an `NSOpenPanel` on macOS, a
    Win32 dialog on Windows), read through the same `createImportSource`.
    It reports a path and nothing else, so `size` is 0 and `mime` empty;
    nothing the library does with a picked file reads either.
  - `saveFile` is music_io's `fileExporter`, the writer every export uses:
    the share sheet on iOS and Android, a real file in Downloads on a
    desktop.
*/
setFileServices({
  pickFile: async ({ accept }) => {
    const extensions = (accept ?? '')
      .split(',')
      .map(rule => rule.trim())
      .filter(rule => rule.startsWith('.'))
      .map(rule => rule.slice(1));
    // Null when the reader changed their mind.
    const uri = await createFilePicker().pickFile(extensions);
    if (!uri) return [];
    const source = createImportSource();
    let name = uri.split('/').pop() ?? 'import';
    try {
      name = decodeURIComponent(name);
    } catch {
      // A name with a bare `%` in it is already the name.
    }
    return [
      {
        name,
        mime: '',
        size: 0,
        uri,
        bytes: async () => new Uint8Array(await source.readBytes(uri)),
        text: () => source.readText(uri),
      },
    ];
  },
  saveFile: ({ name, mime, data }) =>
    getAppServices().io.fileExporter.save(name, data, mime),
});

/*
  The operating system's own pop-up menu, for the library's anchored menus
  (`ToolbarSelect presentation='popup'`: the audio outputs). macOS only, and
  only when the app's native `PopupMenuModule` is there; everywhere else no
  presenter is registered and the design system draws its card against the
  control.

  The module answers the chosen entry's key; the presenter's contract is the
  entry's index, so the index is the key.
*/
type PopupMenu = {
  show(
    items: Array<{ key: string; label: string; selected: boolean }>,
    x: number,
    y: number,
  ): Promise<string | null>;
};
const popupMenu =
  Platform.OS === 'macos'
    ? (NativeModules.PopupMenuModule as PopupMenu | undefined)
    : undefined;
if (popupMenu) {
  setMenuPresenter(async (items, _at, anchor) => {
    const key = await popupMenu.show(
      items.map((item, index) => ({
        key: String(index),
        label: item.label,
        selected: item.selected,
      })),
      // At the trigger's left edge, 30pt below its top: where this menu has
      // always opened (not the contract's `at`, the trigger's bottom-left).
      anchor.x,
      anchor.y + 30,
    );
    const index = key === null ? -1 : Number(key);
    return Number.isInteger(index) && index >= 0 && index < items.length
      ? index
      : null;
  });
}
