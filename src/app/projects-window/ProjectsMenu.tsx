/**
 * The Projects list — the master of `ProjectsMasterDetail`, and the editor's
 * popup of it (`ProjectsPopup`).
 *
 * **The panes** (`PaneKey`). `open` is the documents already open in the
 * editor. It is offered only under a tab bar, where leaving the editor leaves
 * them behind a screen with no other way back; a desktop build keeps its
 * editor window in view. And only signed out: signed in, the open project is
 * in My Projects already.
 *
 * **Connect and My Projects are the same slot, not two items**: signed out,
 * the slot says Connect and opens the sign-in pane; signed in, it says My
 * Projects and opens the list. One detail screen holds both and shows
 * whichever `signedIn` says, so the two can never both be selectable, and a
 * reader who was looking at Connect the moment they finished signing in lands
 * on My Projects rather than a pane that no longer applies to them.
 */
import { useTranslation } from 'react-i18next';
import { SplitMenuList } from '@sudobility/components-rn';

/** Which pane of Projects is asked for (a request, a popup row). */
export type PaneKey =
  'connect' | 'myProjects' | 'open' | 'new' | 'template' | 'import';

/** What each pane is called in the list, and above the pane itself. */
export function paneLabelKey(pane: PaneKey): string {
  return PANE_LABEL[pane];
}

/** A record, so a pane added to the set fails to compile without a name. */
const PANE_LABEL: Record<PaneKey, string> = {
  connect: 'dashboard.connect',
  myProjects: 'dashboard.myProjects',
  open: 'dashboard.openDocuments',
  new: 'newProject.title',
  template: 'dashboard.newFromTemplateAction',
  import: 'dashboard.import',
};

export type ProjectsMenuProps = {
  /** Null where nothing is marked: the editor's popup, which shows no pane. */
  selected: PaneKey | null;
  signedIn: boolean;
  /** Whether to offer the documents open in the editor — see the file comment. */
  showOpen?: boolean;
  onSelect: (pane: PaneKey) => void;
};

export function ProjectsMenu({
  selected,
  signedIn,
  showOpen = false,
  onSelect,
}: ProjectsMenuProps) {
  const { t } = useTranslation();
  const panes: PaneKey[] = [
    signedIn ? 'myProjects' : 'connect',
    ...(showOpen ? (['open'] as const) : []),
    'new',
    'template',
    'import',
  ];

  return (
    <SplitMenuList
      label={t('nav.projects')}
      entries={panes.map(pane => ({ id: pane, label: t(PANE_LABEL[pane]) }))}
      selected={selected}
      onSelect={id => onSelect(id as PaneKey)}
    />
  );
}
