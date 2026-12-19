// Источник факта о застройщике или ЖК и дата обновления.
import type { Fact, Provenance } from '@/domain/types';
import { formatDateRu } from '@/domain/time';
import { Chip, Row, T } from './kit';

export const PROVENANCE: Record<Provenance, { label: string; tone: 'info' | 'primary' | 'violet' }> = {
  developer: { label: 'от застройщика', tone: 'info' },
  verified: { label: 'проверено', tone: 'primary' },
  agent_note: { label: 'заметка агента', tone: 'violet' },
};

export function FactLine({ title, f }: { title: string; f?: Fact }) {
  if (!f) return null;
  return (
    <Row wrap gap={6} style={{ alignItems: 'flex-start' }}>
      <T small sub>{title}:</T>
      <T small style={{ flex: 1 }}>{f.value}</T>
      <Chip label={`${PROVENANCE[f.source].label}${f.sourceTitle ? ` (${f.sourceTitle})` : ''} · ${formatDateRu(f.updatedAt)}`} tone={PROVENANCE[f.source].tone} />
    </Row>
  );
}

