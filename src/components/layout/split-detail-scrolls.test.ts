/**
 * Whatever a master/detail shows as a detail screen can be scrolled.
 *
 * A detail screen is as tall as the layout leaves it, and what it shows is as
 * tall as it is: a form, a list, a page of prose. The pane frame
 * (`detailScreen` in `MasterDetail.tsx`) cannot supply the scrolling itself —
 * half of what it holds are lists that virtualize, and a list inside a scroll
 * view measures nothing and draws nothing — so each screen brings its own, and
 * this is what notices when one does not.
 *
 * Source-scanned, like `screens-reachable`: a rendered test would prove one
 * screen scrolls, where this proves there is none that cannot. It reads each
 * master/detail's `*_DETAIL_SCREENS` for the components it makes screens of,
 * follows a screen defined in the same file down to what it renders, and
 * reads each component from another file for a scrolling container — its own,
 * or `ScreenScaffold`'s.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Every screen that draws a master/detail. */
const MASTER_DETAILS = [
  'src/app/projects-window/ProjectsMasterDetail.tsx',
  'src/screens/SettingsScreen.tsx',
  'src/screens/DocsScreen.tsx',
];

// `ProjectTiles` is a `FlatList` with a grid's columns, as `ScreenScaffold`
// is a `ScrollView` with a title, and building_blocks_rn's `LoginPage` a
// `ScrollView` with the sign-in form in it: a pane that draws one scrolls.
const SCROLLS =
  /<(ScrollView|FlatList|SectionList|ScreenScaffold|ProjectTiles|LoginPage)\b/;

// Transparent wrappers: they carry no scroller of their own and are not what
// the invariant is about.
const WRAPPERS = new Set(['View', 'EmbeddedScreen']);

/**
 * The source of a module-level declaration, `const NAME …` or
 * `function NAME …`, up to the line that closes it.
 */
function declarationOf(source: string, name: string): string | null {
  const start = new RegExp(
    `^(?:export )?(?:const|function) ${name}\\b`,
    'm',
  ).exec(source);
  if (!start) return null;
  const rest = source.slice(start.index);
  // A function closes at the first `}` at the start of a line; a `const` at
  // the first `;` that ends a line the next line does not continue.
  if (start[0].includes('function')) {
    const end = rest.indexOf('\n}\n');
    return end === -1 ? rest : rest.slice(0, end + 3);
  }
  for (const end of rest.matchAll(/;\n/g)) {
    const next = rest[end.index + 2];
    if (next === undefined || !/[ \t]/.test(next)) {
      return rest.slice(0, end.index + 2);
    }
  }
  return rest;
}

/** The file a component named in `file` is imported from, if it is this app's. */
function sourceOf(
  file: string,
  source: string,
  component: string,
): string | null {
  const imported = new RegExp(
    `import\\s*\\{[^}]*\\b${component}\\b[^}]*\\}\\s*from\\s*'([^']+)'`,
  ).exec(source);
  if (!imported) return null;
  const from = imported[1]!;
  const base = from.startsWith('@/')
    ? join('src', from.slice(2))
    : from.startsWith('.')
      ? join(dirname(file), from)
      : null;
  if (!base) return null;
  return [`${base}.tsx`, `${base}.ts`].find(existsSync) ?? null;
}

const isComponentName = (name: string) => /^[A-Z][a-z]\w*$/.test(name);

/**
 * The components the detail screens are made of: the identifiers in
 * `*_DETAIL_SCREENS`, and in the module-level tables it reads (Settings
 * builds its screens from a record of section components).
 */
function detailComponents(source: string): string[] {
  const array = /^export const (\w+_DETAIL_SCREENS)\b/m.exec(source);
  if (!array) return [];
  // What follows the `=`: the declaration's type annotation is not a screen.
  const declaration = declarationOf(source, array[1]!) ?? '';
  const region = declaration.slice(declaration.indexOf('=') + 1);
  const tables = [...region.matchAll(/\b([A-Z][A-Z_]+)\[/g)]
    .map(match => declarationOf(source, match[1]!) ?? '')
    .join('\n');
  const names = [...`${region}\n${tables}`.matchAll(/\b([A-Z]\w+)\b/g)].map(
    match => match[1]!,
  );
  return [...new Set(names.filter(isComponentName))].filter(
    name =>
      declarationOf(source, name) !== null ||
      new RegExp(`import\\s*\\{[^}]*\\b${name}\\b`).test(source),
  );
}

/** Whether `component`, as `file` names it, draws something that scrolls. */
function scrolls(file: string, component: string, depth = 0): boolean {
  if (depth > 4) return false;
  const source = readFileSync(file, 'utf8');
  const local = declarationOf(source, component);
  if (!local) {
    const from = sourceOf(file, source, component);
    return from !== null && SCROLLS.test(readFileSync(from, 'utf8'));
  }
  if (SCROLLS.test(local)) return true;
  const rendered = [
    ...new Set(
      [...local.matchAll(/<([A-Z]\w+)\b/g)]
        .map(match => match[1]!)
        .filter(name => !WRAPPERS.has(name)),
    ),
  ];
  return (
    rendered.length > 0 &&
    rendered.every(name => scrolls(file, name, depth + 1))
  );
}

describe('master/detail detail screens', () => {
  it.each(MASTER_DETAILS)('%s shows only what can be scrolled', file => {
    const source = readFileSync(file, 'utf8');
    const components = detailComponents(source);
    expect(components.length, 'no detail screens found').toBeGreaterThan(0);
    const cannotScroll = components.filter(
      component => !scrolls(file, component),
    );
    expect(cannotScroll).toEqual([]);
  });

  it('knows every master/detail there is', () => {
    // A new one has to be added above, or it is not checked at all.
    const drawn = [
      'src/app/projects-window/ProjectsMasterDetail.tsx',
      'src/screens/SettingsScreen.tsx',
      'src/screens/DocsScreen.tsx',
      'src/screens/DashboardScreen.tsx',
      'src/screens/CommunityScreen.tsx',
      'src/screens/ResourcesScreen.tsx',
      'src/screens/ProjectsScreen.tsx',
    ].filter(
      file =>
        existsSync(file) &&
        /<(AppMasterDetail|MasterDetailLayout)\b/.test(
          readFileSync(file, 'utf8'),
        ),
    );
    expect(drawn.sort()).toEqual([...MASTER_DETAILS].sort());
  });
});
