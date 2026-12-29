/**
 * Projects, as master and detail (`MasterDetailLayout`'s navigator form).
 *
 * What is pinned here: wide, the home pane fills the detail until something is
 * chosen, and a choice or a request replaces it; the Connect / My Projects
 * slot follows the session; and the reader stays on the pane they drilled
 * into across a rotation that collapses the split and opens it again — but
 * not on one they never chose. The panes themselves talk to the server and
 * the document store; they are stood in for, so the detail is a plain marker
 * this test can see. The list (the master) is the real one, since it is what
 * a row press chooses from.
 */
import { jest } from '@jest/globals';
import i18next from 'i18next';
import { fireEvent } from '@testing-library/react-native';
import { DocumentList } from '@/documents/document-list';
import { DocumentsProvider } from '@/documents/DocumentsContext';
import { renderWithApp } from '@/test/render';

const mockUser = jest.fn<() => unknown>();

jest.mock('@/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser(),
    signOut: async () => {},
    getToken: async () => null,
  }),
}));
jest.mock('@/config/useServerContext', () => ({
  useServerContext: () => null,
  publicServerContext: () => ({ token: null }),
}));
jest.mock('@/features/projects/useServerProjectCreation', () => ({
  useServerProjectCreation: () => ({ account: {}, create: async () => null }),
  ServerProjectCreationFeedback: () => null,
}));
jest.mock('@/features/documents/useSingleDocumentGuard', () => ({
  useSingleDocumentGuard: () => ({
    guard: (run: () => void) => run(),
    prompt: null,
  }),
}));

function mockPane(name: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require('react-native') as typeof import('react-native');
  return () => <Text>{name}</Text>;
}
jest.mock('./MyProjectsPane', () => ({
  MyProjectsPane: mockPane('my-projects pane'),
}));
jest.mock('./NewPane', () => ({ NewPane: mockPane('new pane') }));
jest.mock('./TemplatePane', () => ({
  TemplatePane: mockPane('template pane'),
}));
jest.mock('./ImportPane', () => ({ ImportPane: mockPane('import pane') }));
jest.mock('./OpenDocumentsPane', () => ({
  OpenDocumentsPane: mockPane('open pane'),
}));
jest.mock('@/features/account/SignInPage', () => ({
  SignInPage: mockPane('sign-in page'),
}));

const { ProjectsMasterDetail } =
  require('./ProjectsMasterDetail') as typeof import('./ProjectsMasterDetail');

/** The visible string for a key; i18n is started by the first render. */
const label = (key: string): string => i18next.t(key);

type Requested = { pane: import('./ProjectsMenu').PaneKey; at: number };

function tree(requested?: Requested) {
  return (
    <DocumentsProvider list={new DocumentList()}>
      <ProjectsMasterDetail
        collapsible
        requested={requested}
        onProjectOpened={() => {}}
        onOpenCredits={() => {}}
      />
    </DocumentsProvider>
  );
}

function setup(requested?: Requested) {
  return renderWithApp(tree(requested));
}

const layoutOf = (view: ReturnType<typeof setup>) => (width: number) =>
  fireEvent(view.getByTestId('master-detail'), 'layout', {
    nativeEvent: { layout: { width, height: 800, x: 0, y: 0 } },
  });

beforeEach(() => {
  // Signed out, so the list opens on New — a local start that needs no server.
  mockUser.mockReturnValue(null);
});

describe('ProjectsMasterDetail, wide', () => {
  it('shows the home pane beside the list until something is chosen', () => {
    const view = setup();
    layoutOf(view)(900);
    // Signed out, the home pane is New.
    expect(view.getByText('new pane')).toBeTruthy();
    fireEvent.press(view.getByText(label('dashboard.newFromTemplateAction')));
    expect(view.getByText('template pane')).toBeTruthy();
    expect(view.queryByText('new pane')).toBeNull();
    // Choosing another resets the detail to it.
    fireEvent.press(view.getByText(label('dashboard.import')));
    expect(view.getByText('import pane')).toBeTruthy();
    expect(view.queryByText('template pane')).toBeNull();
  });

  it('opens My Projects first once signed in, and Connect is the same slot', () => {
    mockUser.mockReturnValue({ uid: 'u1' });
    const view = setup();
    layoutOf(view)(900);
    expect(view.getByText('my-projects pane')).toBeTruthy();
    expect(view.queryByText(label('dashboard.connect'))).toBeNull();
  });

  it('turns Connect into My Projects in place when the reader signs in', () => {
    const view = setup();
    layoutOf(view)(900);
    fireEvent.press(view.getByText(label('dashboard.connect')));
    expect(view.getByText('sign-in page')).toBeTruthy();
    mockUser.mockReturnValue({ uid: 'u1' });
    view.rerender(tree());
    expect(view.getByText('my-projects pane')).toBeTruthy();
    expect(view.queryByText('sign-in page')).toBeNull();
  });

  it('shows a pane asked for from outside, and the same request again after another choice', () => {
    const view = setup({ pane: 'import', at: 1 });
    layoutOf(view)(900);
    expect(view.getByText('import pane')).toBeTruthy();
    fireEvent.press(view.getByText(label('dashboard.newFromTemplateAction')));
    expect(view.getByText('template pane')).toBeTruthy();
    view.rerender(tree({ pane: 'import', at: 2 }));
    expect(view.getByText('import pane')).toBeTruthy();
  });
});

describe('ProjectsMasterDetail, collapsed', () => {
  it('stays on the open pane after a rotation collapses the split, once drilled in', () => {
    const view = setup();
    const layout = layoutOf(view);
    // One column (a phone in portrait): the sidebar, the pane not beside it.
    layout(390);
    expect(view.queryByText('template pane')).toBeNull();
    // Drill into a pane: it is pushed over the sidebar.
    fireEvent.press(view.getByText(label('dashboard.newFromTemplateAction')));
    expect(view.getByText('template pane')).toBeTruthy();
    // Rotate to landscape (two columns) and back to portrait (one): still on
    // the pane, not dropped back to the sidebar.
    layout(900);
    layout(390);
    expect(view.getByText('template pane')).toBeTruthy();
  });

  it('stays on the sidebar across a rotation when nothing was drilled into', () => {
    // The mirror: without a drill-in, a collapse reopens on the sidebar, so the
    // default New pane is not rendered over it.
    const view = setup();
    const layout = layoutOf(view);
    layout(390);
    layout(900);
    layout(390);
    expect(view.queryByText('new pane')).toBeNull();
  });
});
