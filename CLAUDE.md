# music_app_rn (Moosiac, native)

> **Git: never auto-commit or auto-push.** Leave work in the working tree; run
> `git commit`/`push`/`gh pr create` only when the user asks in that turn.

Native Moosiac for iOS, iPad, Android, macOS, and a React Native **Windows**
target. Windows is a Composition (new-architecture) **Win32** app — not UWP —
with explicit fallbacks for score rendering, file dialogs and printing; none of
its native code has ever been compiled. Details and remaining work:
`music_app/docs/rn-windows-findings.md`.

**This repo is UI and arrangement only.** Every rule about music lives in the
libraries — if you are about to write score maths here, it belongs elsewhere:

`music_types` (model, vocabulary, pure helpers) · `music_editing` (editing +
its state) · `music_lib` (app state, commands, adapters, player binding, docs
content, device prefs, the document store) · `music_drawing` (layout +
renderer) · `music_player` (scheduler) with synths `music_synth` (web) /
`music_synth_rn` (native) / `music_sample_engine` (MP3 fallback) · `music_io`
(files) · `music_client` (network) · `music_ui` (the editor UI, one source shared with the web app; imported from the package root, host in `src/config/musicUi.tsx`) ·
`routing` (route registry + Navigator contract).

Per-feature behavior, availability rules and the "why" of each control are
documented **in each file's own header comment** — read the component before
changing it. This file holds only the cross-cutting, non-obvious facts.

## Commands

- `bun install` — deps (runs `patch-package` on postinstall; see Patches).
  `@sudobility/*` is on GitHub Packages (`.npmrc`); needs a `read:packages`
  `_authToken` for `npm.pkg.github.com` in your user `~/.npmrc`.
- `bun run verify` — format, typecheck, lint, vitest (the `.test.ts` half). Before any push.
- `bun run test:components` — jest (the `.test.tsx` half)
- `bun run start` (Metro, port 8092) · `bun run ios` / `android` / `macos` / `windows`

## How it differs from the web app

- **The store is per document** (`createDocumentStore` from music_lib), not
  per app — a desktop edits several scores at once. `MusicDocument = { id, store }`
  (`src/documents/document.ts`). `title`/`origin`/`dirty`/`saveState` are store state.
- **No auth gate** — a local `.moo` needs no account. Server projects are added
  by signing in; anything server-backed reports `serverAvailable` rather than failing.
- **Drawing is Skia through the same renderer**: music_drawing paints into the
  layers of `@sudobility/ui/canvas` (a recorded picture per layer, so only the
  layer that changed is drawn again); the print path still uses
  `createSkiaContext2D` directly.
- **The reader sees a _bar_; the code keeps `Measure`** (a pickup has an index,
  no number). Keys use the model's word ("Replace Bars").

## Load-bearing gotchas (each cost a debugging cycle)

- **React / react-native / react-native-macos are one locked trio; wrong = crash
  at launch.** `react@19.3.1`, `react-native@0.83.10`, `react-native-macos@0.83.0`.
  Each RN ships a renderer compiled against one exact React version and asserts it
  ("Incompatible React versions…"). Not avoidable by "running Fabric" —
  `Animated`'s native driver reaches the Paper shim unconditionally.
  `react-versions.test.ts` pins it.
- **Two test runners, split by extension.** `*.test.ts` → vitest (node, no RN);
  `*.test.tsx` → jest (RN preset). `jest.config.cjs` is load-bearing: the
  transform allow-list must name every ESM dep *and* allow bun's
  `.bun/<pkg>@<ver>/node_modules/<pkg>` layout; the Paper renderer is stubbed; a
  20s timeout; `jest.mocks.cjs`/`jest.firebase.cjs` cover modules that throw at
  import. A `.test.tsx` using `jest.fn()` must `import { jest } from '@jest/globals'`
  or **typecheck** (not the test) fails. RNTL is pinned to **v13** (v14's
  reconciler wants React 19.1.0, this app is 19.3.1).
- **Unpublished sibling libs (`ui`, `music_ui`, `music_spatial`, `routing`) are
  installed with `~/projects/ui/scripts/dev-sync.sh <lib-dir>[,<lib-dir>] .`**
  (packs each as the registry would; build the lib first). `bun add`/`bun
  install`/`bun update` undo it: re-sync after. A `file:` dep must never be
  committed (CI/Xcode Cloud have no sibling checkout). Never copy the script
  into this repo.
- **`@sudobility/music_ui`**: `MusicUiHost` (`src/config/musicUi.tsx`) is
  mounted in `App.tsx` and in `src/test/render.tsx`; it hands the library the
  i18n bundle as texts (the library imports no i18next) and this app's
  heroicons as `icons` (`MUSIC_UI_ICONS`, one per `MusicIconName`: add the
  entry when the library adds a name, or it falls back to a text glyph).
  **Import everything from the package root** (`@sudobility/music_ui`): the
  components are the web app's, with web-vocabulary props (`onClick`,
  `pressed`, `aria-label`, `open`, `store={doc.store}`). There is no
  `/native` (or `/web`) subpath: `FieldRow` (`onChange`), `PressableCard`
  (`onClick`, `hint`), `ScoreSetupFields`, the layout and the score sheet
  are root exports. `ThemeModeProvider` (root) is mounted by
  `src/config/ThemeContext.tsx`; the library's `useInk` reads dark mode from
  it. The library has no platform pairs any more, so
  `"moduleSuffixes": [".native", ""]` in `tsconfig.json` is no longer needed
  for it (left in place). **`tsc` reads the library's `dist` types;
  Metro and jest read its `src`**: after a library change, `bun run build`
  there before dev-syncing, or the typecheck sees the old API. A jest mock of
  a library piece mocks the root (`jest.mock('@sudobility/music_ui', …)`) or
  the file under `node_modules/@sudobility/music_ui/src/<area>/`.
  - **Host services** (`src/config/musicUiServices.ts`, imported for its
    side effect by `musicUi.tsx`): the library holds no React Native code, so
    what it needs from the platform is registered there once.
    `setMusicServices` (theme ink as hex, `Appearance`, `AppState`, the form
    factor hook, the synth's outputs, the groove audition, "a text field has
    focus") and the design system's `setFileServices`: `pickFile` is this
    app's document picker (`createFilePicker` + `createImportSource`),
    `saveFile` is music_io's `fileExporter` (`getAppServices().io`). On
    macOS it also registers the design system's `setMenuPresenter` around
    the native `PopupMenuModule`, which the library's anchored menus
    (`ToolbarSelect presentation='popup'`: the audio outputs) open through,
    at the trigger's left edge 30pt below its top (the presenter's `anchor`
    box: `anchor.x`, `anchor.y + 30`); elsewhere they draw a card against
    the control. A test
    of a library piece that asks the platform something (the OS scheme, the
    focused field) imports `@/config/musicUiServices`.
  - **The editor layout is the library's `AppLayout`**, one arrangement for
    the web app and both React Native apps (rows, keyboard height, inspector
    state and its trade with the track gutter, Spatial stage, safe-area rows
    as spacers under `app-layout-inset-{top,left,right,bottom}` test ids).
    `src/components/layout/AppLayout.tsx` is the glue around it: see
    Structure. The pane rules are the library's too (`EmbeddedScreen`,
    `useEmbedded`, `useSidesHandled`, `useContentPadding`, `DetailPane`,
    `useDetailScrollPadding`, the panel widths, `ScreenBackBar`); this app
    keeps only what reads React Navigation or the safe area
    (`MasterDetail.tsx`, `detail-safe-area.tsx`, `ScreenBackBar.tsx`,
    `TitledScreen.tsx`).
  - **The score sheet is the library's `ScoreEditorView`** on
    `@sudobility/ui/canvas` (`CanvasScroller` + `LayeredCanvas`: Skia on
    iOS / Android / macOS, picture views on Windows). The editor mounts it
    with `chrome={false}` (the editing bar, lyric bar, actions sheet and
    shortcuts are the layout's rows) and `pointerGestures={false}` (a drag
    scrolls); the published page with `readOnly`. On macOS both pass
    `caret={MacPlayhead}` (`src/features/score/MacPlayhead.tsx`, this app's
    native `@moosiac/playhead` view): a native-driven animation was measured
    not to reach a view on react-native-macos, and the shared caret layer is
    native-driven there.
  - **Desktop keys**: `App.tsx` wraps the navigator in
    `KeyboardShortcutRoot` (components-rn), which feeds the library's
    `useKeyboardShortcut` on macOS and Windows (a plain view elsewhere).
    `subscribeDesktopEditorKeys` (the menu bar's key path) is still passed to
    `useEditorShortcuts`: a Cmd combo the menu claims never reaches a view. A
    press reported both ways is handled once.
  The library's own React Native tests run here under jest:
  `src/music-ui/` (key texts, a host that carries nothing; helpers in
  `src/music-ui/test/`).
- **`@sudobility` packages need a `default` export condition** or jest resolves
  them as missing; auth_lib/routing subpaths are mapped by path in `jest.config.cjs`.
- **A `className` must appear in source as a complete literal** — Tailwind scans
  text, so interpolating classes into a template string silently drops them.
- **Never size from `useWindowDimensions()`** — on macOS it reports the display,
  not the window. Use `useContainerSize()` (`onLayout`).
- **A horizontal `ScrollView` in a column needs `flexGrow: 0` and a height.**

## Native / build

- **macOS build flags live in `macos/Podfile`** (not a shell): `react-native-audio-api`
  needs `DISABLE_AUDIOAPI_STATIC_EXTERNAL_LIBS=1` **and** `DISABLE_AUDIOAPI_FFMPEG=1`.
  (RN 0.81 once needed a `post_install` `fmt` patch for clang 21 / Xcode 26; RN
  0.83's fmt 12.1.0 fixed it and the patch was deleted — see the Podfile comment.)
  Firebase pods stay on CocoaPods, every pod a static framework.
- **`react-native.config.js` traps:** a project-level `platforms` entry *replaces*
  a package's own (only add one to remove a platform); `podspecPath` is absolute,
  Android `sourceDir` is relative; `react-native config` is not the oracle for
  macOS — check `macos/Podfile.lock`. Diagnose with `bunx react-native config | grep <pkg>`.
- **The tab bar is `react-native-bottom-tabs`** (`@bottom-tabs/react-navigation`,
  both `1.5.0`) — a real `UITabBarController`/Material bar. `@react-navigation/bottom-tabs/unstable`
  aborts on mount under RN 0.83.
- **Firebase runs the JS SDK everywhere** (the China proxy is a `fetch` wrapper).
  `.env` is everything JS reads; `GoogleService-Info.plist` (must be in the Xcode
  target) and `google-services.json` configure native analytics only. `pod install`
  needs `GoogleUtilities`/`RecaptchaInterop` as modular headers — a refused install
  leaves old Pods, so check `Pods/Manifest.lock`.
- **App Store requirements:** the Mac app is sandboxed (entitlements at
  `macos/.../music_app_rn.entitlements`) and declares `LSApplicationCategoryType`;
  `NSPhotoLibraryUsageDescription`/`NSMicrophoneUsageDescription` must stay (the
  binary is scanned for the picker/recorder modules even though no prompt shows).
- **Every orientation is supported** (a foldable has a narrow portrait cover
  screen); bars `flex-wrap` rather than assume a wide screen. `UIRequiresFullScreen`
  is false on iPhone, true-via-plist elsewhere.
- **Android:** `JAVA_HOME` = Homebrew `openjdk@17`; emulators `Pixel_Tablet` /
  `Pixel_10_Phone`; `adb reverse tcp:8092` (Metro) and `tcp:8032` (API).

## Structure

- `src/documents/` — the tab over music_lib's document store, the open-document
  list (`document-list.ts`), import/export, recents, and `rn-storage.ts` (the one
  filesystem-bound file).
- `src/config/` — platform services: `initialize.ts`, `native-player.ts`
  (music_player scheduler + music_synth_rn backend, MP3 fallback), `useDevicePrefs.ts`,
  theme (`designTheme.ts`/`themeVars.ts`; the Swiss theme must match the web app).
- `src/components/layout/AppLayout.tsx` — the editor's glue around
  `@sudobility/music_ui`'s shared `AppLayout`: the document and its player
  binding, device prefs, the safe-area reads and `useSafeEdges` (top left to
  the navigator where it draws a header), the header-overlap measurement, the
  menu-bar / native-header / tab-bar predicates, Edit-menu commands, desktop
  keys, the screenshot scene, and the state joining the editing bar, the score,
  the lyric bar and the actions sheet (the library's slots). If the shared
  layout lacks something, fix the library, not a private arrangement here.
- `src/app/` — navigation, `tab-bar.ts`/`native-header.ts` predicates, menu
  commands, the React Navigation `MusicNavigator` adapter (`navigator.ts`).
- `src/features/*` — app-side glue around the library components.
- `__architecture.test.ts` enforces that non-UI logic lives in libraries (with an
  allow-list of platform-glue exceptions, reasoned per entry).

## Master/detail (Projects, Docs, Settings)

`MasterDetailLayout`'s **navigator form** from components-rn, wrapped once in
`src/components/layout/MasterDetail.tsx` (`AppMasterDetail`, `masterScreen`,
`detailScreen`) — shared verbatim with music_player_app_rn. The sizes and the
pane's frame (`usePrimaryPanelWidth`, `DETAIL_MIN_WIDTH`, `DetailPane`,
`routeKey`) are music_ui's `panes`, re-exported from that file. Wide (tablet, landscape phone, every desktop window): two
independent stacks; a list row calls `useMasterDetail().showDetail({ name })`,
which resets the detail stack. Narrow: one stack nested in the tab, so Back is
the system's. The choice survives a rotation; `defaultDetail` fills a wide pane
with nothing chosen but is **not** a choice (a collapse reopens on the list).
Screen arrays are module constants; a screen reaches its host's callbacks
through a React context (`ProjectsHostContext`, `SettingsHostContext`,
`DocsHostContext`) — `useNavigation()` inside answers the pane's own stack.
Requests from outside (`Dashboard.pane`, `Settings.section` + `at`,
`docs/:topicId`) are fed in as `detailRoute`; Docs writes the choice back to its
`topicId` param. Every detail screen must scroll (`split-detail-scrolls.test.ts`
scans `*_DETAIL_SCREENS`). Community/Resources are not split views:
`TitledScreen`.

## Claude (MCP) section

Settings lists **AI assistants** (`screens/settings/ClaudeSection.tsx`) for everyone, signed
in or not: `McpConnectPage` from `@sudobility/mcp_pages`, which reads
`GET <MUSIC_API_URL>/mcp/info` and shares the link to the Claude plugin music_api serves. The
component owns its scroll view, so the section supplies the theme colours, the pane padding
and the bottom inset itself. Approving an assistant's connection is the web app's page
(music_app `/oauth/authorize`), not this app's. The package's own copy is English.

## Credits (payments)

Credits are sold through `@sudobility/consumables_pages` →
`@sudobility/payments`, wired in `src/features/credits/credit-store-service.ts`
and nowhere else: `configureCreditPayments({ keys, siteUrl })` with every
platform's key (`VITE_REVENUECAT_API_KEY_IOS|ANDROID|MACOS|WINDOWS`; `siteUrl`
is `MUSIC_WEB_URL`). The App Store on iOS and macOS and Google Play on Android
go through `react-native-purchases`; Windows reads the catalog with the web
SDK and opens `<web>/<lang>/checkout?kind=credits&workspace=…&package=…` in
the browser (music_app's `/:lang/checkout`). No file names a store or an SDK.
`createMusicCreditAdapter` there is `createCreditAdapter({ storePurchase:
'strict' })`: a store purchase is confirmed by the store's own transaction,
for the exact offering and the account that asked (the rules live in
`consumables_pages`; this app imports no `purchase` from the payment layer).
A platform without a key sells nothing (`hasCreditStore()`). The Windows test
puts the Windows store in place with `@sudobility/payments/testing`.

## Patches

Dependency fixes via `patch-package` on postinstall (see `patchedDependencies`
in `package.json`): `@shopify/react-native-skia`, `react-native-audio-api`,
`react-native-bottom-tabs`, `react-native-macos`, `react-native-purchases`
(adds macOS to its podspec), `react-native-svg`. See
`patches/README.md`. A `Podfile.lock` entry proves
a pod resolved, not that it compiles (Skia needed the same patch sudojo_app_rn uses).

## Screen rendering — safe area

Honour the device safe area on every screen with `useSafeAreaInsets()` /
`SafeAreaView` — never a hard-coded padding. Decide per axis by whether it
scrolls: a non-scrolling axis pads by the inset; a scrolling axis renders
full-bleed with scroll insets. Under a tab navigator `insets.bottom` already
includes the tab bar — don't add it twice. One rule: `useSafeEdges()`
(`src/platform/safe-edges.ts`).
