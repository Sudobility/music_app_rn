/**
 * The editor: this app's glue around the one shared arrangement,
 * `AppLayout` of `@sudobility/music_ui` (the web app and both React Native
 * apps mount the same one, so somebody who knows where the transport is on
 * one does not look for it on another).
 *
 * **The library owns the arrangement**: the row order (title bar where there
 * is no menu bar or native header to carry it, tabs, editing bar, the score
 * with the inspector beside it, the lyric bar, the job strip, transport,
 * keyboard, status bar), the keyboard's height (half of the room it shares
 * with the score), the inspector's open state and its default, the trade
 * between the inspector and the full track gutter on a touch device
 * (`trackInfoShown`; macOS keeps both), the Spatial stage in the score's
 * place, and the safe-area rows (each row paints to the screen's edges while
 * its content clears the cutouts the rule names).
 *
 * **What stays here is what the library cannot reach**: the document and its
 * player binding, the device preferences, the safe-area reads and the one
 * rule about which edges to clear (`useSafeEdges`), the measurement of how
 * far the navigator's header overlaps the editor, the predicates for the
 * menu bar / native header / tab bar, the Edit menu's commands, the desktop
 * key events, the store-screenshot scene, and the state that joins the
 * editing bar, the score, the lyric bar and the actions sheet (which the
 * library lays out as slots).
 */
import { Platform, StatusBar as RNStatusBar, View } from 'react-native';
import {
  findEvent,
  findTrack,
  isNoteEvent,
  isVocalInstrumentValue,
} from '@sudobility/music_types';
import type { NoteEvent } from '@sudobility/music_types';
import { useSafeAreaInsets } from '@/platform/SafeArea';
import { useSafeEdges } from '@/platform/safe-edges';
import { HeaderHeightContext } from '@react-navigation/elements';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useStore } from 'zustand';
import {
  beginLyricEntry as beginLyricEntryAt,
  getMusicSelection,
  routeScorePress,
  runScoreContextAction,
  scoreContextMenuModel,
  selectForContextMenu,
  useClipboardPrompts,
} from '@sudobility/music_editing';
import { VoiceRecordButton } from '@/features/score-editor/VoiceRecordButton';
import { MacPlayhead } from '@/features/score/MacPlayhead';
import type { ReplaceScope } from '@sudobility/music_types';
import {
  AppLayout as EditorLayout,
  ClipboardPromptSheets,
  EditorToolbar,
  LyricEntryBar,
  ScoreActionsSheet,
  ScoreEditorView,
  renderThemeFor,
  useEditorShortcuts,
  usePlayerBinding,
  useThemeMode,
} from '@sudobility/music_ui';
import type {
  GenerationChoicesProps,
  ProjectOriginProps,
  ScrollOffset,
} from '@sudobility/music_ui';
import { useScreenshotScene } from '@/features/screenshots/screenshot-scene';
import { DocumentTabs } from '@/features/documents/DocumentTabs';
import {
  hasMenuBar,
  subscribeDesktopEditorKeys,
  useMenuAvailability,
  useMenuCommand,
} from '@/app/menu-commands';
import type { MenuCommand } from '@/app/menu-commands';
import type { ScoreContextAction } from '@sudobility/music_types';
import { hasNativeHeader } from '@/app/native-header';
import { hasTabBar } from '@/app/tab-bar';
import { devicePrefs, useDevicePrefs } from '@/config/useDevicePrefs';
import { libraryCopy } from '@/config/initialize';
import type { ReactNode } from 'react';
import type { MusicDocument } from '@/documents/document';
import type { ScoreCanvasHit, LayoutMode } from '@sudobility/music_types';

// The rule itself is the library's now; re-exported for what read it here.
export { trackInfoShown } from '@sudobility/music_ui';

export type AppLayoutProps = {
  document: MusicDocument;
  onSave: () => void;
  onExport: () => void;
  /** An export is being written. See `TitleBar`. */
  exporting?: boolean;
  /** Shows the keyboard shortcuts. Absent where the holder has no sheet for them. */
  onShortcuts?: () => void;
  /** Reports a server-side voice transcription job to the editor's job strip. */
  onVoiceTranscriptionJob?: (
    projectId: string,
    cancel: () => void,
    progress?: {
      stage: 'plan' | 'part' | 'section' | 'chunk';
      label: string;
      done: number;
      total: number;
    },
  ) => void;
  /**
   * The export sheet, mounted here rather than built here.
   *
   * Which formats exist and how one is written is the editor screen's business
   * — it owns the services. What this layout owns is *where* a sheet is
   * mounted: inside the safe area, above everything, so it is not clipped by
   * the scrolling toolbar that opens it.
   */
  exportSheet?: ReactNode;
  /**
   * The row that says a job owns the score — a generation in progress.
   *
   * Mounted between the score and the transport rather than over the
   * notation: the job's notes stream into the score as they are written, and
   * the score is what the reader opened it to watch. What must not happen
   * meanwhile is refused by `scoreReadOnly`, `playDisabled` and the store's
   * edit lock, not by hiding the sheet.
   */
  overlay?: ReactNode;
  /**
   * Drops the score's touch handlers, so a tap neither moves the caret nor
   * opens the menu that edits. For a project a job is writing.
   */
  scoreReadOnly?: boolean;
  /** Keeps the transport's Play off. For a score about to be replaced. */
  playDisabled?: boolean;
  /**
   * Generate Again, for a project whose score came from a generation: shown on
   * the property sheet's Score tab, where the web shows it. Absent otherwise.
   */
  generation?: GenerationChoicesProps;
  /**
   * Where the open project came from — its job, file, recording or source
   * project — shown on the Score tab above Generate Again, as on the web.
   * Absent for a document with no project.
   */
  origin?: ProjectOriginProps;
  /** Opens the snapshot history. Absent for a document with no project. */
  onSnapshots?: () => void;
  /**
   * Asks the server to rewrite part of the score.
   *
   * Passed through to the toolbar rather than the title bar: replacing is
   * something you do *to a selection*, so it belongs beside the other things
   * that act on one.
   */
  onReplace?: (scope: ReplaceScope) => void;
  /** Asks the server for one more track, matched to this score. */
  onGenerateTrack?: () => void;
  /** Generates the bars just inserted by the editor toolbar. */
  onGenerateInsertedBars?: () => void | Promise<void>;
  /** Prints. Absent on a build with no print service to talk to. */
  onPrint?: () => void;
  /** True while the pages are being rendered, which is not instant. */
  printing?: boolean;
  /**
   * Where the score opens scrolled to, and where to report it on the way out —
   * the document list's memory for this tab (see `ScoreEditorView.initialScroll`).
   */
  initialScroll?: ScrollOffset | null;
  onLeaveScroll?: (offset: ScrollOffset) => void;
  /**
   * False while the editor is mounted but not on screen — behind the Projects
   * or Settings tab — so the Edit menu neither offers nor runs score actions
   * nobody can see. Defaults to true.
   */
  menuActive?: boolean;
  shortcutsEnabled?: boolean;
};

/** The Edit menu's clipboard items, by the score action each one runs. */
const EDIT_MENU_COMMAND: Partial<Record<ScoreContextAction, MenuCommand>> = {
  cut: 'edit.cut',
  copy: 'edit.copy',
  paste: 'edit.paste',
  delete: 'edit.delete',
  selectAll: 'edit.selectAll',
};
const EDIT_MENU_ACTION: Partial<Record<MenuCommand, ScoreContextAction>> =
  Object.fromEntries(
    Object.entries(EDIT_MENU_COMMAND).map(([action, command]) => [
      command,
      action,
    ]),
  );

export function AppLayout({
  document,
  onSave,
  onExport,
  exporting = false,
  onShortcuts,
  onVoiceTranscriptionJob,
  exportSheet,
  overlay,
  scoreReadOnly = false,
  playDisabled = false,
  generation,
  origin,
  onSnapshots,
  onReplace,
  onGenerateTrack,
  onGenerateInsertedBars,
  onPrint,
  printing,
  initialScroll,
  onLeaveScroll,
  menuActive = true,
  shortcutsEnabled = true,
}: AppLayoutProps) {
  /*
    How far the navigator's header reaches over the editor, on an iPhone.

    The native stack lays the screen out below the bar's standard height, but
    the bar the editor's header draws is taller than that: a title with its
    save badge and two clusters of glass buttons. Measured on an iPhone 18 Pro
    in landscape, the header was 78pt and the screen began at 54, so the
    editor toolbar's top 24pt sat under the bar. The difference is measured
    rather than assumed, so a bar that fits leaves it at zero.

    **Not on an iPad.** There the native stack insets the screen below the full
    header with no overlap left — measured as zero, fullscreen and in a Stage
    Manager window alike. Running the measurement there bought nothing and cost
    a flash: `rootTop` is read while the screen is still settling below the
    header, so the first frames saw it too small and padded a tall blank band
    between the header and the editing bar that vanished once it settled. iPad
    is `isPad`, not a width, so a narrow window keeps the overlap off too.
  */
  const isPad = (Platform as { isPad?: boolean }).isPad === true;
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const rootRef = useRef<View>(null);
  const [rootTop, setRootTop] = useState<number | null>(null);
  const headerOverlap =
    Platform.OS === 'ios' && !isPad && hasNativeHeader() && rootTop !== null
      ? Math.max(0, Math.ceil(headerHeight - rootTop))
      : 0;
  const insets = useSafeAreaInsets();
  /*
    Which edges the layout clears: the one rule (`useSafeEdges`), less the top
    where the navigator draws a header. The header has already cleared the
    status bar there; clearing it again left an empty band under the header.
  */
  const edges = useSafeEdges();
  const safeEdges = useMemo(
    () => (hasNativeHeader() ? { ...edges, top: false } : edges),
    [edges],
  );
  /*
    A device pref, expanded by default and remembered, as on the web. It was a
    `useState(true)` here: collapsed on every launch and forgotten on every tab,
    so a reader who played from the keyboard reopened it every time.
  */
  const keyboardCollapsed = useDevicePrefs(s => s.keyboardCollapsed);
  /*
    Page by default, matching the web app. Continuous is one wide system, which
    is the right shape for following a single line and the wrong one for reading
    a full score on a phone.
  */
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('page');
  /*
    The Spatial 3D stage, in the notation's place while on. Session state,
    not a device preference, as on the web: a view you step into and out of,
    not a way the app is set up. `SpatialSection` itself switches the
    Unplugged mix on for as long as it is mounted.
  */
  const [spatialActive, setSpatialActive] = useState(false);
  /*
    The reader's choice of track gutter. The layout trades the full gutter
    for the inspector where the two cannot share the screen (`trackInfoShown`)
    and hands the score the result.
  */
  const chosenTrackInfo = useDevicePrefs(s => s.trackInfo);
  // The scheme the app resolved (`ThemeContext`), which the notation follows.
  const theme = renderThemeFor(useThemeMode());
  const score = useStore(document.store, s => s.score);
  const sharedSelection = useSyncExternalStore(
    onChange => getMusicSelection().subscribe(onChange),
    () => getMusicSelection().selection,
    () => getMusicSelection().selection,
  );
  /*
    music_lib's `bindPlayer`, bound to this document's store: loading each
    score, mirroring the transport into the store, looping the selection and
    reporting failures as toasts — the web adapter's rules, not a copy of them.
  */
  const transport = usePlayerBinding(document.store);
  /*
    A store screenshot (`ScreenshotLinks.tsx`): the Spatial stage on or off
    and the transport playing or stopped, as the scene states. After the
    binding above, whose effect has to run first.
  */
  useScreenshotScene(
    'layout',
    scene => {
      const editor = scene.screen === 'editor' ? scene : null;
      setSpatialActive(editor?.spatial ?? false);
      const playing = document.store.getState().state === 'playing';
      if (editor?.play) {
        if (!playing) void transport.togglePlay();
      } else if (playing) {
        transport.stop();
      }
    },
    document.id,
  );

  /**
   * Lyric entry in progress: the *active track's* notes in tick order, as they
   * were when entry began, and the note at or after the caret to start on — so
   * "start writing words here" means what it looks like. `beginLyricEntry`
   * (music_editing, the web editor's call) decides both, and answers null with
   * nothing to write under or while the transport plays — this layout used to
   * work the notes out itself and would open the bar mid-playback, where the
   * store refused every syllable typed into it.
   */
  const [lyricEntry, setLyricEntry] = useState<{
    notes: NoteEvent[];
    startIndex: number;
  } | null>(null);
  const expectedLyricSelectionRef = useRef<readonly string[] | null>(null);

  const selectedLyricNotes = useMemo(() => {
    if (!score || sharedSelection.eventIds.length === 0) return [];
    const selected = sharedSelection.eventIds
      .map(id => findEvent(score, id))
      .filter(
        (event): event is NoteEvent => event !== null && isNoteEvent(event),
      );
    if (selected.length === 0) return [];
    const tracks = selected.map(note => findTrack(score, note.trackId));
    return tracks.every(
      track =>
        track !== null && isVocalInstrumentValue(String(track.midiProgram)),
    )
      ? selected
      : [];
  }, [score, sharedSelection.eventIds]);

  useEffect(() => {
    if (lyricEntry === null) return;
    const selectedIds = sharedSelection.eventIds;
    const expectedIds = expectedLyricSelectionRef.current;
    const selectionIsExpected =
      expectedIds !== null &&
      expectedIds.length === selectedIds.length &&
      expectedIds.every((id, index) => id === selectedIds[index]);
    if (selectionIsExpected) return;
    if (selectedLyricNotes.length === 0) {
      expectedLyricSelectionRef.current = null;
      setLyricEntry(null);
      return;
    }
    expectedLyricSelectionRef.current = [...selectedIds];
    setLyricEntry({ notes: selectedLyricNotes, startIndex: 0 });
  }, [lyricEntry, selectedLyricNotes, sharedSelection.eventIds]);
  const beginLyricEntry = useCallback(() => {
    const entry = beginLyricEntryAt(document.store);
    if (entry)
      expectedLyricSelectionRef.current = [...sharedSelection.eventIds];
    if (entry)
      setLyricEntry({ notes: entry.notes, startIndex: entry.startIndex });
  }, [document, sharedSelection.eventIds]);

  /*
    The long-press menu. Held here rather than in the score view because the
    actions it offers are the store's, and the score view's job ends at turning
    a touch into a place in the music.
  */
  const [actionsOpen, setActionsOpen] = useState(false);
  /*
    The bar a measure-range selection extends from.

    A ref, not state: it is read inside the tap handler and must never cause a
    render — the same reason the web app keeps it in one. The rule for using it
    is `routeScorePress`'s; this only holds it.
  */
  const measureAnchor = useRef<number | null>(null);
  const selection = useStore(document.store, s => s.selection);
  const clipboard = useStore(document.store, s => s.clipboard);
  const isPlaying = useStore(document.store, s => s.state) === 'playing';
  const clipboardPrompts = useClipboardPrompts(document.store);
  useEditorShortcuts(
    document.store,
    transport,
    clipboardPrompts,
    menuActive &&
      shortcutsEnabled &&
      !scoreReadOnly &&
      !actionsOpen &&
      !lyricEntry &&
      !spatialActive,
    subscribeDesktopEditorKeys,
  );

  /*
    The Edit menu's Cut, Copy, Paste, Delete and Select All, on the score (a
    desktop build). They reach here only when no text field has focus — one
    that has answers them itself — and run exactly what the score's own
    actions menu runs, the cut and paste prompts included. Each is enabled
    exactly when that menu would enable it.
  */
  const scoreActions = useMemo(
    () =>
      scoreContextMenuModel({
        selection,
        clipboard,
        playing: isPlaying,
        score: document.store.getState().score,
      }),
    [selection, clipboard, isPlaying, document],
  );
  useMenuAvailability(
    useMemo(
      () =>
        menuActive
          ? scoreActions.entries
              .filter(entry => entry.enabled && EDIT_MENU_COMMAND[entry.action])
              .map(entry => EDIT_MENU_COMMAND[entry.action] as MenuCommand)
          : [],
      [scoreActions, menuActive],
    ),
  );
  useMenuCommand(
    useCallback(
      (command: MenuCommand) => {
        const action = EDIT_MENU_ACTION[command];
        if (!action || !menuActive) return;
        runScoreContextAction(document.store, action, {
          requestCut: clipboardPrompts.requestCut,
          requestPaste: clipboardPrompts.requestPaste,
        });
      },
      [document, clipboardPrompts, menuActive],
    ),
  );

  /*
    A tap on the score, whatever it landed on. music_editing's `routeScorePress`
    is the web's click handler — the gutter makes a track active, the bar band
    selects a bar, a note selects its chord, a stave aims the caret or, with
    note input on, writes the pressed pitch after taking the display lenses off.
    This used to be five callbacks here, each choosing a store action, and the
    native answers had drifted from the web's.

    Touch has no Shift or Cmd, so both are false; a hardware keyboard's
    modifiers are not reported to a touch on React Native.
  */
  const onScorePress = useCallback(
    (hit: ScoreCanvasHit | null, pointTick: number | null) => {
      const store = document.store;
      measureAnchor.current = routeScorePress(store, hit, {
        shift: false,
        mod: false,
        noteInput: store.getState().noteInput,
        pitchDisplay: store.getState().pitchDisplay,
        anchor: measureAnchor.current,
        pointTick,
      });
    },
    [document],
  );

  /*
    A long press selects what it landed on and opens the menu on that —
    `selectForContextMenu`, the web's right-click. **A press inside the existing
    selection keeps it**, and a press on a bare stave selects nothing and moves
    nothing: this used to aim the caret first, which cleared the very selection
    the menu was then opened to act on.
  */
  const onScoreLongPress = useCallback(
    (hit: ScoreCanvasHit | null) => {
      measureAnchor.current = selectForContextMenu(
        document.store,
        hit,
        measureAnchor.current,
      );
      setActionsOpen(true);
    },
    [document],
  );

  if (!score) return null;
  return (
    /*
      A view of this app's own around the shared layout, for the one thing
      measured here: where the editor begins in the window, which is what the
      header's overlap is worked out from.
    */
    <View
      ref={rootRef}
      className="flex-1"
      onLayout={() => {
        rootRef.current?.measureInWindow((_x, y) => setRootTop(y));
      }}
    >
      {/*
        The title bar is red (`bg-primary`); its clock and battery read in
        light ink. The status bar is app-based, so this entry wins while the
        editor is on screen and reverts to `ThemedStatusBar` on the way out.
        iOS only — Android draws the editor header below an opaque status bar.
      */}
      {Platform.OS === 'ios' ? <RNStatusBar barStyle="light-content" /> : null}
      <EditorLayout
        store={document.store}
        libraryCopy={libraryCopy}
        transport={transport}
        /*
        Hidden wherever a menu bar exists to carry its buttons instead —
        `hasMenuBar()` is the honest test, exactly as `menu-commands.ts`
        argues for itself. macOS and Windows both grow one; iOS and Android
        never will, and it is this bar or nothing there. Every button here has
        a menu command by the same name's platform module: Save is `file.save`,
        Undo/Redo are `edit.undo`/`edit.redo`, Export is the five `export.*`
        formats, Print is `file.print`, Snapshots is `file.snapshots`, and
        Projects/Settings are `nav.projects`/`nav.settings` — see
        `MenuFileCommands` and `EditorScreen` for where each lands.

        Hidden on iOS and Android as well, where the same buttons are on the
        navigator's header — the navigation bar and the top app bar — put
        there by `useEditorHeader`. Drawn here they would be there twice.
      */
        appBar={
          hasMenuBar() || hasNativeHeader()
            ? null
            : {
                onSave,
                onExport,
                exporting,
                ...(onShortcuts ? { onShortcuts } : {}),
                ...(onSnapshots ? { onSnapshots } : {}),
                ...(onPrint ? { onPrint } : {}),
                ...(printing === undefined ? {} : { printDisabled: printing }),
              }
        }
        /*
        No tab strip under a tab bar: one project is open at a time there
        (`DocumentList`'s `single`), so there is never a second tab to show.
      */
        {...(hasTabBar() ? {} : { tabs: <DocumentTabs /> })}
        renderToolbar={slot => (
          <EditorToolbar
            document={document}
            layoutMode={layoutMode}
            onLayoutModeChange={setLayoutMode}
            onEnterLyrics={beginLyricEntry}
            inspectorVisible={slot.inspectorOpen}
            {...(onGenerateTrack ? { onGenerateTrack } : {})}
            {...(onGenerateInsertedBars ? { onGenerateInsertedBars } : {})}
            {...(onVoiceTranscriptionJob ? { onVoiceTranscriptionJob } : {})}
            onToggleInspector={slot.onToggleInspector}
            devicePrefs={devicePrefs}
            renderVoiceRecord={opts => (
              <VoiceRecordButton
                document={document}
                {...(opts.onTranscriptionJob
                  ? { onTranscriptionJob: opts.onTranscriptionJob }
                  : {})}
              />
            )}
          />
        )}
        /*
          The sheet alone (`chrome={false}`): the editing bar, the lyric bar,
          the actions sheet and the shortcuts are this layout's, placed in
          the rows above. The right cutout is the score's to clear while no
          inspector stands beside it (`slot.rightInset`): as padding in page
          mode and as a scroll inset in continuous mode.
        */
        renderScore={slot => (
          <ScoreEditorView
            store={document.store}
            chrome={false}
            locked={slot.readOnly}
            layoutMode={layoutMode}
            theme={theme}
            {...(slot.trackInfo ? { trackInfo: slot.trackInfo } : {})}
            rightInset={slot.rightInset}
            {...(slot.readOnly
              ? {}
              : { onPress: onScorePress, onLongPress: onScoreLongPress })}
            {...(initialScroll === undefined ? {} : { initialScroll })}
            {...(onLeaveScroll ? { onLeaveScroll } : {})}
            /*
              The Mac's caret is this app's native view: a native-driven
              animation was measured not to reach a view there.
            */
            {...(Platform.OS === 'macos' ? { caret: MacPlayhead } : {})}
            /*
              A drag scrolls, as it always has here; the mouse gestures the
              shared sheet offers a desktop are not verified on the Mac.
            */
            pointerGestures={false}
          />
        )}
        /*
          Replace goes to the property sheet, not the toolbar: the scope is
          the tab. Replace Notes sits beside the note you selected, Replace
          Measures beside the bars, Replace Track beside the part, which is
          where the web app puts all three.
        */
        inspector={{
          ...(onReplace ? { onOpenReplace: onReplace } : {}),
          ...(generation ? { generation } : {}),
          ...(origin ? { origin } : {}),
        }}
        /*
          Above both bars: while writing words, the field is what the
          software keyboard must not cover.
        */
        belowScore={
          lyricEntry !== null && selectedLyricNotes.length > 0 ? (
            <LyricEntryBar
              store={document.store}
              notes={lyricEntry.notes}
              startIndex={lyricEntry.startIndex}
              onSelectNote={noteId => {
                expectedLyricSelectionRef.current = [noteId];
                document.store.getState().setSelection({
                  eventIds: [noteId],
                  measureIds: [],
                  trackIds: [],
                });
              }}
              onClose={() => setLyricEntry(null)}
            />
          ) : null
        }
        statusStrip={overlay}
        scoreReadOnly={scoreReadOnly}
        playDisabled={playDisabled}
        keyboardCollapsed={keyboardCollapsed}
        onToggleKeyboard={() =>
          devicePrefs.getState().setKeyboardCollapsed(!keyboardCollapsed)
        }
        // Held here, not by the layout: the screenshot scene sets it.
        spatialActive={spatialActive}
        onSpatialActiveChange={setSpatialActive}
        trackInfo={chosenTrackInfo}
        insets={insets}
        safeEdges={safeEdges}
        headerOverlap={headerOverlap}
      >
        <ScoreActionsSheet
          open={actionsOpen}
          /*
            music_editing's model — entries, enabled rules and the subject, bars
            counted across tracks — the same one the web's right-click menu draws.
          */
          model={scoreContextMenuModel({
            selection,
            clipboard,
            playing: isPlaying,
            score,
          })}
          /*
            Re-checked against the store as it is now, so an entry chosen after
            the transport started is refused rather than trusted to the flag. Cut
            and paste ask the same insert-or-replace question the shortcuts do.
          */
          onAction={action => {
            runScoreContextAction(document.store, action, {
              requestCut: clipboardPrompts.requestCut,
              requestPaste: clipboardPrompts.requestPaste,
            });
          }}
          onClose={() => setActionsOpen(false)}
        />
        <ClipboardPromptSheets clipboard={clipboardPrompts} />
        {exportSheet}
      </EditorLayout>
    </View>
  );
}
