import { useEffect, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ALL_TEMPLATES, filterTemplates } from '../../core/bots';
import { pop, push } from '../../core/nav';
import type { Template, TemplateCategory } from '../../core/protocol';
import { useStore } from '../../core/store';
import { useHere, usePhase } from '../../shell/Here';
import { openTemplate } from '../../sheets/AddBot';
import { useStyles } from '../../theme/styles';
import { useTheme } from '../../theme/ThemeContext';
import type { Theme } from '../../theme/tokens';
import { sans } from '../../theme/type';
import { useActive } from '../../ui/active';
import { Bones } from '../../ui/Bones';
import { Chip } from '../../ui/Chip';
import { PageHead } from '../../ui/Head';
import { Icon } from '../../ui/Icon';
import { Mascot } from '../../ui/Mascot';
import { Press } from '../../ui/Press';

type Category = TemplateCategory | typeof ALL_TEMPLATES;

const FACE = 48;
const ROW = 76;
const END = 24;
const CATEGORIES: { value: Category; text: string }[] = [
  { value: ALL_TEMPLATES, text: 'All' },
  { value: 'engineering', text: 'Code' },
  { value: 'ops', text: 'Servers' },
  { value: 'research', text: 'Research' },
  { value: 'personal', text: 'For you' },
];

const styles = (t: Theme) =>
  StyleSheet.create({
    view: { flex: 1, backgroundColor: t.bg },
    ownBox: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16 },
    own: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: ROW, borderRadius: 22, paddingHorizontal: 16, backgroundColor: t.surface },
    chips: { flexGrow: 0 },
    chipsIn: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 18 },
    body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: ROW, paddingRight: 20, borderBottomWidth: 1, borderBottomColor: t.border },
    words: { flex: 1, minWidth: 0, gap: 2 },
    title: { ...sans(17, 600, 22), color: t.text },
    text: { ...sans(15, 400, 20), color: t.textMuted },
  });

function Ready({ template, onPress }: { template: Template; onPress: () => void }) {
  const t = useTheme();
  const s = useStyles(styles);
  return (
    <Press soft style={s.row} label={`${template.name}, ${template.description}`} onPress={onPress}>
      <Mascot bot={{ id: -1, avatarSeed: template.avatarSeed, avatarColor: template.avatarColor }} mood="idle" size={FACE} />
      <View style={s.body}>
        <View style={s.words}>
          <Text style={s.title} numberOfLines={1}>
            {template.name}
          </Text>
          <Text style={s.text} numberOfLines={1}>
            {template.description}
          </Text>
        </View>
        <Icon name="next" size={18} color={t.textMuted} />
      </View>
    </Press>
  );
}

export function NewBot() {
  const t = useTheme();
  const s = useStyles(styles);
  const insets = useSafeAreaInsets();
  const scope = useHere();
  const feed = scope.bots;
  const active = useActive();
  const phase = usePhase();
  const { templates } = useStore(feed.store);
  const [category, setCategory] = useState<Category>(ALL_TEMPLATES);
  useEffect(() => {
    if (active && phase === 'live') feed.openTemplates();
  }, [feed, active, phase]);
  const head = (
    <>
      <View style={s.ownBox}>
        <Press soft style={s.own} label="Describe my own, say it in one sentence" onPress={() => push({ name: 'describe' })}>
          <Icon name="spark" size={26} color={t.accent} />
          <View style={s.words}>
            <Text style={s.title}>Describe my own</Text>
            <Text style={s.text}>Say it in one sentence</Text>
          </View>
          <Icon name="next" size={18} color={t.textMuted} />
        </Press>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips} contentContainerStyle={s.chipsIn}>
        {CATEGORIES.map(item => (
          <Chip key={item.value} text={item.text} on={category === item.value} onPress={() => setCategory(item.value)} />
        ))}
      </ScrollView>
    </>
  );
  return (
    <View style={s.view}>
      <PageHead title="New bot" onBack={pop} />
      <FlatList
        data={templates ? filterTemplates(templates, category) : []}
        renderItem={({ item }) => <Ready template={item} onPress={() => openTemplate(scope, item)} />}
        keyExtractor={template => template.id}
        ListHeaderComponent={head}
        ListEmptyComponent={templates ? undefined : <Bones />}
        contentContainerStyle={{ paddingBottom: insets.bottom + END }}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}
