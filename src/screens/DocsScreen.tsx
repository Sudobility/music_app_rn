/**
 * The documentation, master–detail as on the web.
 *
 * The topic list and its i18n keys come from `DOCS_TOPICS` in
 * `@sudobility/music_lib`, so the two apps document the same product from
 * one description — the web's own docs page is built the same way, from
 * structure plus copy keys rather than prose in the component.
 *
 * Three of the web's sections are built from live data rather than described in
 * prose — the instrument table reads the GM catalogue, the shortcut table reads
 * `SHORTCUTS`, and the format tables read the format list — because prose about
 * a table is a copy of that table. The instrument and shortcut sections do the
 * same here; the shortcut one is a sheet of its own.
 *
 * A topic about the interface opens with a figure of the element it is about
 * (`features/docs/figures.ts`) — the element, not the screen it sits on.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NavigationProp, RouteProp } from '@react-navigation/native';
import { ScreenBackBar } from '@/components/layout/ScreenBackBar';
import type { MainTabParamList } from '@/app/Navigation';
import { useDetailScroll } from '@/components/layout/detail-safe-area';
import {
  AppMasterDetail,
  detailScreen,
  masterScreen,
} from '@/components/layout/MasterDetail';
import {
  Button,
  SplitMenuList,
  Text,
  useMasterDetail,
  type MasterDetailRoute,
  type MasterDetailScreen,
  type SplitMenuEntry,
} from '@sudobility/components-rn';

import { InstrumentReference } from '@/features/docs/InstrumentReference';
import { FormatReference } from '@/features/docs/FormatReference';
import { DocsFigure } from '@/features/docs/DocsFigure';
import { ShortcutHelpDialog } from '@sudobility/music_ui_rn';
import { hasDesktopEditorShortcuts } from '@/app/menu-commands';
import { DOCS_GROUPS } from '@sudobility/music_types';
import type { DocsGroup } from '@sudobility/music_types';
import { DOCS_TOPICS, docsGroupLabelKey } from '@sudobility/music_lib';
import { trackScreenView } from '@/analytics';

type DocsTopic = (typeof DOCS_TOPICS)[number];

const topicRoute = (topicId: string): MasterDetailRoute => ({
  name: 'DocsTopic',
  params: { topicId },
});

const topicOf = (params: object | undefined): DocsTopic | undefined => {
  const id = (params as { topicId?: string } | undefined)?.topicId;
  return id ? DOCS_TOPICS.find(d => d.id === id) : undefined;
};

/**
 * Wide with nothing chosen: the first topic, rather than a blank pane — the
 * web redirects `/docs` to the first topic the same way.
 */
const FIRST_TOPIC = topicRoute(DOCS_TOPICS[0]?.id ?? '');

/** What a topic needs from the screen that holds it. */
const DocsHostContext = createContext<{ onOpenShortcuts?: () => void }>({});

/** The topic list, under the web's group headings. */
function DocsTopicsScreen() {
  const { t } = useTranslation();
  const { isWide, selected, showDetail } = useMasterDetail();
  /*
    Under the web's group headings — Start here, Using the app, Reference —
    through music_lib's `docsGroupLabelKey`. The list was one flat run of
    sixteen topics here, so a reader looking for the reference tables had
    nothing to navigate by.
  */
  const entries: SplitMenuEntry[] = DOCS_GROUPS.flatMap((group: DocsGroup) => {
    const topics = DOCS_TOPICS.filter(d => d.group === group);
    if (topics.length === 0) return [];
    return [
      {
        id: `group:${group}`,
        label: t(docsGroupLabelKey(group)),
        heading: true,
      },
      ...topics.map(d => ({ id: d.id, label: t(d.title) })),
    ];
  });
  const shown =
    topicOf(selected?.params) ?? (isWide ? topicOf(FIRST_TOPIC.params) : null);
  return (
    <SplitMenuList
      label={t('docs.title')}
      entries={entries}
      selected={shown?.id ?? null}
      onSelect={id => showDetail(topicRoute(id))}
    />
  );
}

/** The chosen topic, by its route's `topicId`. */
function DocsTopicScreen({ route }: { route: { params?: object } }) {
  const { onOpenShortcuts } = useContext(DocsHostContext);
  return (
    <DocsTopicView
      topic={topicOf(route.params)}
      onOpenShortcuts={onOpenShortcuts}
    />
  );
}

export const DOCS_MASTER_SCREENS: MasterDetailScreen[] = [
  masterScreen('DocsTopics', DocsTopicsScreen, 'docs.title'),
];

export const DOCS_DETAIL_SCREENS: MasterDetailScreen[] = [
  detailScreen(
    'DocsTopic',
    DocsTopicScreen,
    params => {
      const topic = topicOf(params);
      return i18next.t(topic ? topic.title : 'docs.title');
    },
    { capped: true },
  ),
];

export function DocsScreen() {
  useEffect(() => {
    trackScreenView('DocsScreen');
  }, []);

  // The selection is the route's own param, so a deep link to `docs/:topicId`
  // opens that topic and the URL and the screen are one address — the web's
  // model. The layout's choice is written back to it, so the two stay one. An
  // unknown id (`docs/bogus`) is treated as no selection: the list leads and
  // the first topic fills the detail beside it.
  const route = useRoute<RouteProp<MainTabParamList, 'Docs'>>();
  const navigation = useNavigation<NavigationProp<MainTabParamList, 'Docs'>>();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const selectedTopic = topicOf(route.params);
  const detailRoute = selectedTopic ? topicRoute(selectedTopic.id) : null;

  return (
    <DocsHostContext.Provider
      value={{
        onOpenShortcuts: hasDesktopEditorShortcuts()
          ? () => setShortcutsOpen(true)
          : undefined,
      }}
    >
      <View className="bg-background flex-1">
        {/* The way back; nothing at all where the stack draws its own header. */}
        <View className="px-4">
          <ScreenBackBar />
        </View>
        <AppMasterDetail
          masterScreens={DOCS_MASTER_SCREENS}
          detailScreens={DOCS_DETAIL_SCREENS}
          defaultDetail={FIRST_TOPIC}
          detailRoute={detailRoute}
          onDetailRouteChange={next =>
            navigation.setParams({ topicId: topicOf(next?.params)?.id })
          }
        />
        {shortcutsOpen ? (
          <ShortcutHelpDialog open onClose={() => setShortcutsOpen(false)} />
        ) : null}
      </View>
    </DocsHostContext.Provider>
  );
}

/**
 * The chosen topic, in the detail pane. A `ScrollView`, so it follows the one
 * rule for a vertically-scrollable surface (`useDetailScroll`): full-bleed with
 * a scroll inset, its sides left to the pane, which already cleared them.
 */
function DocsTopicView({
  topic,
  onOpenShortcuts,
}: {
  topic: DocsTopic | undefined;
  onOpenShortcuts?: () => void;
}) {
  const { t } = useTranslation();
  const detail = useDetailScroll({ gap: 12 });
  return (
    <ScrollView {...detail} className="flex-1">
      {topic ? (
        <>
          <Text className="text-muted-foreground text-base">
            {t(topic.summary)}
          </Text>
          {/*
            The element the topic is about, captured from this app. Nothing for
            a topic that has no figure.
          */}
          <DocsFigure topic={topic.id} />
          {topic.sections.map(section => (
            <View key={section.heading} className="gap-1 pt-2">
              <Text className="text-foreground font-medium">
                {t(section.heading)}
              </Text>
              {section.body.map(key => (
                <Text key={key} className="text-foreground text-base">
                  {t(key)}
                </Text>
              ))}
            </View>
          ))}
          {/*
            The live-data sections. Prose about a table is a copy of that table,
            so the instrument list is read from the catalogue and the shortcuts
            from the bindings — neither can go stale.
          */}
          {topic.widget === 'instruments' ? <InstrumentReference /> : null}
          {/*
            The format tables. This branch was missing entirely, so the topic
            that carries `widget: 'formats'` rendered a heading with nothing
            under it — the one place the docs promised a table and showed none.
          */}
          {topic.widget === 'formats' ? <FormatReference /> : null}
          {/*
            The shortcut table is a sheet of its own, so this opens it rather
            than printing it twice — but it points *actionably*. It used to be a
            sentence naming a screen with no way to reach it, which is a dead
            end dressed as a cross-reference.
          */}
          {topic.widget === 'shortcuts' && onOpenShortcuts ? (
            <Button variant="outline" onPress={onOpenShortcuts}>
              {t('docs.seeShortcutsScreen')}
            </Button>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}
