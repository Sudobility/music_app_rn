/**
 * Projects, as master and detail: the list (`ProjectsMenu`) and whichever
 * pane it has chosen, each a screen of the app's master/detail
 * (`components/layout/MasterDetail.tsx`) — two stacks side by side where it
 * is wide, one stack where it is narrow. See `ProjectsMenu.tsx` for the set
 * of panes and why Connect and My Projects are one slot, not two.
 *
 * One component in two places. On macOS and Windows it is the content of the
 * separate Projects window (`ProjectsWindow.tsx`); on iOS and Android it is
 * the Projects tab (`ProjectsScreen.tsx`). What differs is what happens once
 * a project is open, so that is the caller's: `onProjectOpened` and
 * `onOpenCredits`. The panes reach them, and the rest of what this component
 * owns, through `ProjectsHostContext` — they are screens of navigation trees
 * of their own, which React context crosses and props cannot.
 *
 * **Left by opening a project, never by anything drawn here.** New,
 * Template, an existing project chosen from My Projects, and every format
 * under Import all funnel through `onProjectOpened` — on a desktop it
 * focuses the main window and dismisses this one, under a tab bar it pushes
 * the editor — so picking a project always lands the reader somewhere they
 * can see it. Signing in is deliberately not on that list: it only swaps
 * which pane the list's first slot is.
 *
 * Wide with nothing chosen, the detail is the home pane: My Projects signed
 * in — the reader's own projects are what they came for — and New signed out,
 * where there are none. It follows the session, which is often restored a
 * moment after mount, until the reader chooses something themselves.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import i18next from 'i18next';
import {
  FormModal,
  Text,
  useMasterDetail,
  type MasterDetailRoute,
  type MasterDetailScreen,
} from '@sudobility/components-rn';
import type { ProjectTemplate } from '@sudobility/music_lib';
import type { NewProjectSubmission } from '@/features/projects/useNewProjectForm';
import { newDocument, openProjectInto } from '@/documents/document';
import type { MusicDocument } from '@/documents/document';
import {
  useActiveDocument,
  useDocumentList,
  useDocumentServices,
  useDocuments,
} from '@/documents/DocumentsContext';
import {
  ServerProjectCreationFeedback,
  useServerProjectCreation,
} from '@/features/projects/useServerProjectCreation';
import { useAuth } from '@/auth/AuthContext';
import { useServerContext } from '@/config/useServerContext';
import {
  AppMasterDetail,
  detailScreen,
  masterScreen,
} from '@/components/layout/MasterDetail';
import { SignInPage } from '@/features/account/SignInPage';
import { useSingleDocumentGuard } from '@/features/documents/useSingleDocumentGuard';
import { ProjectsMenu, paneLabelKey } from './ProjectsMenu';
import type { PaneKey } from './ProjectsMenu';
import { MyProjectsPane } from './MyProjectsPane';
import { NewPane } from './NewPane';
import { TemplatePane } from './TemplatePane';
import { ImportPane } from './ImportPane';
import { OpenDocumentsPane } from './OpenDocumentsPane';
import { usePendingAction } from '@sudobility/music_ui_rn';

export type ProjectsMasterDetailProps = {
  /**
   * A document was opened: show it. Called with the project's id when the
   * caller should navigate to the editor and let it read the project (the tab
   * arrangement, so the click moves at once); with no id when the document is
   * already open and active (a blank, a template, an import, or the desktop,
   * which has read it before revealing it).
   */
  onProjectOpened: (projectId?: string) => void;
  /** The reader is out of credits and asked where to get more. */
  onOpenCredits: () => void;
  /**
   * A pane asked for from outside — the editor's popup of this list.
   * `at` tells one request from the next: asking for the same pane twice is
   * two requests, and the second must win over a choice made in between.
   */
  requested?: { pane: PaneKey; at: number } | undefined;
  /**
   * Whether one project is open at a time, as under a tab bar. The open one
   * is then offered in the list (`ProjectsMenu.tsx`), and opening another
   * asks before it closes work that has nowhere to be saved.
   */
  single?: boolean;
  /**
   * Whether the layout collapses to one column where it is narrow — the
   * Projects tab on a phone in portrait. Off for the desktop Projects window,
   * which is only ever shown wide.
   */
  collapsible?: boolean;
};

/** Each pane's detail screen; the Connect / My Projects slot is one screen. */
const PANE_SCREEN: Record<PaneKey, string> = {
  connect: 'ProjectsAccount',
  myProjects: 'ProjectsAccount',
  open: 'ProjectsOpen',
  new: 'ProjectsNew',
  template: 'ProjectsTemplate',
  import: 'ProjectsImport',
};

const paneRoute = (pane: PaneKey): MasterDetailRoute => ({
  name: PANE_SCREEN[pane],
});

/** What the panes and the list need from the component that holds them. */
type ProjectsHost = {
  signedIn: boolean;
  /** Whether the Open pane is offered — see `ProjectsMenu.tsx`. */
  offersOpen: boolean;
  /** The pane shown wide when nothing is chosen. */
  home: PaneKey;
  guard: (run: () => void) => void;
  openExisting: (id: string) => void;
  submitNew: (submission: NewProjectSubmission) => void;
  chooseTemplate: (template: ProjectTemplate) => void;
  activate: (document: MusicDocument) => void;
  projectOpened: (projectId?: string) => void;
  onOpenCredits: () => void;
  newProjectAccount: Parameters<typeof NewPane>[0]['account'];
  creating: boolean;
};

const ProjectsHostContext = createContext<ProjectsHost | null>(null);

function useProjectsHost(): ProjectsHost {
  const host = useContext(ProjectsHostContext);
  if (!host) throw new Error('A Projects pane outside ProjectsMasterDetail');
  return host;
}

/** The list: the chosen pane marked, or the home pane where it is shown. */
function ProjectsListScreen() {
  const { signedIn, offersOpen, home } = useProjectsHost();
  const { isWide, selected, showDetail, showMaster } = useMasterDetail();
  const chosen = (Object.keys(PANE_SCREEN) as PaneKey[]).find(
    pane =>
      PANE_SCREEN[pane] === selected?.name &&
      // The slot is marked as whichever of its two it is now.
      (PANE_SCREEN[pane] !== 'ProjectsAccount' ||
        pane === (signedIn ? 'myProjects' : 'connect')),
  );
  // The last open document was closed while its pane was showing, or the
  // reader signed in and the pane went away: back to the list (wide, the
  // home pane).
  const openGone = selected?.name === PANE_SCREEN.open && !offersOpen;
  useEffect(() => {
    if (openGone) showMaster();
  }, [openGone, showMaster]);

  return (
    <ProjectsMenu
      selected={chosen ?? (isWide ? home : null)}
      signedIn={signedIn}
      showOpen={offersOpen}
      onSelect={pane => showDetail(paneRoute(pane))}
    />
  );
}

/**
 * Connect signed out, My Projects signed in. Connect is where a reader goes
 * in order to sign in, so it is the page (`LoginPage`), which brings its own
 * scrolling.
 */
function AccountSlotScreen({
  navigation,
}: {
  navigation: { setOptions: (options: { title: string }) => void };
}) {
  const { t } = useTranslation();
  const { signedIn, guard, openExisting } = useProjectsHost();
  const title = t(paneLabelKey(signedIn ? 'myProjects' : 'connect'));
  useLayoutEffect(() => {
    navigation.setOptions({ title });
  }, [navigation, title]);
  return signedIn ? (
    <MyProjectsPane onOpen={id => guard(() => openExisting(id))} />
  ) : (
    <SignInPage />
  );
}

function OpenScreen() {
  const { activate } = useProjectsHost();
  return <OpenDocumentsPane onOpen={activate} />;
}

function NewScreen() {
  const { newProjectAccount, creating, onOpenCredits, guard, submitNew } =
    useProjectsHost();
  return (
    <NewPane
      account={newProjectAccount}
      submitting={creating}
      onOpenCredits={onOpenCredits}
      onSubmit={submission => guard(() => submitNew(submission))}
    />
  );
}

function TemplateScreen() {
  const { guard, chooseTemplate } = useProjectsHost();
  return (
    <TemplatePane
      onChoose={template => guard(() => chooseTemplate(template))}
    />
  );
}

function ImportScreen() {
  const { projectOpened, guard } = useProjectsHost();
  return <ImportPane onOpened={projectOpened} guard={guard} />;
}

export const PROJECTS_MASTER_SCREENS: MasterDetailScreen[] = [
  masterScreen('ProjectsList', ProjectsListScreen, 'nav.projects'),
];

export const PROJECTS_DETAIL_SCREENS: MasterDetailScreen[] = [
  // Titled by the screen itself, which knows which of the two it is.
  detailScreen('ProjectsAccount', AccountSlotScreen, () =>
    i18next.t(paneLabelKey('connect')),
  ),
  detailScreen('ProjectsOpen', OpenScreen, paneLabelKey('open')),
  detailScreen('ProjectsNew', NewScreen, paneLabelKey('new')),
  detailScreen('ProjectsTemplate', TemplateScreen, paneLabelKey('template')),
  detailScreen('ProjectsImport', ImportScreen, paneLabelKey('import')),
];

export function ProjectsMasterDetail({
  onProjectOpened: projectOpened,
  onOpenCredits,
  requested,
  single = false,
  collapsible = false,
}: ProjectsMasterDetailProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const serverContext = useServerContext();
  const list = useDocumentList();
  const services = useDocumentServices();
  // Unused directly, but reading it keeps this component subscribed to the
  // same document-list changes `useActiveDocument` consumers elsewhere react
  // to — cheap insurance against a future pane needing "what's open" without
  // remembering to add the subscription back.
  useActiveDocument();
  const creation = useServerProjectCreation();
  // Create spins from the press until the new project is open: the creation
  // and the read of what it made are one wait.
  const creatingNew = usePendingAction();
  const runCreateNew = creatingNew.run;
  const signedIn = user !== null;
  const home: PaneKey = signedIn ? 'myProjects' : 'new';
  const defaultDetail = useMemo(() => paneRoute(home), [home]);
  const [failure, setFailure] = useState<string | null>(null);

  // The chosen pane: the layout's choice, kept in step, and replaced by a
  // request from outside.
  const requestedPane = requested?.pane;
  const requestedAt = requested?.at;
  const [detailRoute, setDetailRoute] = useState<MasterDetailRoute | null>(
    requestedPane ? paneRoute(requestedPane) : null,
  );
  useEffect(() => {
    if (requestedPane !== undefined) setDetailRoute(paneRoute(requestedPane));
  }, [requestedPane, requestedAt]);

  // A model writes into a project on the server, so generating needs an
  // account with a server behind it — and credits, by music_lib's rules. The
  // same account `MenuFileCommands`'s File-menu New hands its sheet.
  const newProjectAccount = {
    ...creation.account,
    serverAvailable: serverContext !== null,
  };

  const { documents } = useDocuments();
  /*
    Not offered when signed in: the open project is one of the reader's own,
    and My Projects already lists it — two entries leading to one project.
  */
  const offersOpen = single && documents.length > 0 && !signedIn;
  const { guard, prompt } = useSingleDocumentGuard(single);

  const openExisting = useCallback(
    (id: string) => {
      /*
        Under a tab bar the editor is a route that opens the project itself
        (`EditorScreen` reads `projectId` and shows a loader while it reads), so
        navigate straight there rather than awaiting the fetch here — a click
        used to sit on the Projects screen for the whole read before anything
        moved. A desktop has no such route: the Projects window opens the
        document into the shared list and then reveals it, so it still reads
        first.
      */
      if (single) {
        projectOpened(id);
        return;
      }
      openProjectInto(list, services, id)
        .then(() => projectOpened())
        .catch((error: unknown) =>
          setFailure(error instanceof Error ? error.message : String(error)),
        );
    },
    [single, list, services, projectOpened],
  );

  const submitNew = useCallback(
    (submission: NewProjectSubmission) => {
      if (submission.kind === 'blank') {
        list.open(
          newDocument(services, {
            score: submission.score,
            title: submission.title,
          }),
        );
        projectOpened();
        return;
      }
      void runCreateNew(async () => {
        const projectId = await creation.create(submission);
        if (projectId === null) return;
        try {
          await openProjectInto(list, services, projectId);
          projectOpened();
        } catch (error) {
          setFailure(error instanceof Error ? error.message : String(error));
        }
      });
    },
    [list, services, creation, projectOpened, runCreateNew],
  );

  const chooseTemplate = useCallback(
    (template: ProjectTemplate) => {
      list.open(
        newDocument(services, {
          score: template.build(),
          title: template.name,
        }),
      );
      projectOpened();
    },
    [list, services, projectOpened],
  );

  const activate = useCallback(
    (document: MusicDocument) => {
      list.activate(document.id);
      projectOpened();
    },
    [list, projectOpened],
  );

  const host: ProjectsHost = {
    signedIn,
    offersOpen,
    home,
    guard,
    openExisting,
    submitNew,
    chooseTemplate,
    activate,
    projectOpened,
    onOpenCredits,
    newProjectAccount,
    creating: creatingNew.pending,
  };

  return (
    <ProjectsHostContext.Provider value={host}>
      <AppMasterDetail
        masterScreens={PROJECTS_MASTER_SCREENS}
        detailScreens={PROJECTS_DETAIL_SCREENS}
        defaultDetail={defaultDetail}
        detailRoute={detailRoute}
        onDetailRouteChange={setDetailRoute}
        // Opening a project leaves this for the full-screen editor, which is a
        // navigation push, not a detail here.
        collapsible={collapsible}
      />
      {prompt}
      <ServerProjectCreationFeedback
        creation={creation}
        onOpenCredits={onOpenCredits}
      />
      <FormModal
        visible={failure !== null}
        title={t('errors.openProject')}
        onClose={() => setFailure(null)}
        onSave={() => setFailure(null)}
        saveLabel={t('common.ok')}
        closeAriaLabel={t('common.closeDialog')}
      >
        <Text className="text-foreground text-base">{failure}</Text>
      </FormModal>
    </ProjectsHostContext.Provider>
  );
}
