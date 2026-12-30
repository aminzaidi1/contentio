import { describe, expect, it } from 'vitest';
import { thinkbridgePages, thinkbridgePosts } from '../src/data/seed';
import { FORMATS, STAGES } from '../src/data/types';

describe('ThinkBridge seed', () => {
  it('holds the queue and the 20 post batch, once each', () => {
    expect(thinkbridgePosts).toHaveLength(25);
    expect(new Set(thinkbridgePosts.map((p) => p.id)).size).toBe(25);
    expect(thinkbridgePosts.map((p) => p.postNo).sort((a, b) => Number(a) - Number(b))).toEqual(
      Array.from({ length: 25 }, (_, i) => String(i + 11)),
    );
    expect(thinkbridgePages).toEqual([expect.objectContaining({ id: 'thinkbridgeglobal', kind: 'ours' })]);
  });

  it('uses app stages and formats, with scheduling state in notes', () => {
    for (const p of thinkbridgePosts) {
      expect(STAGES).toContain(p.status);
      expect(FORMATS).toContain(p.format);
      expect(p.page).toBe('thinkbridgeglobal');
      expect(p.plannedOn).toMatch(/^202[67]-\d\d-\d\d$/);
      expect(p.keyword).toBeTruthy();
    }
    expect(thinkbridgePosts.filter((p) => p.notes?.startsWith('Scheduled on Instagram'))).toHaveLength(20);
    expect(thinkbridgePosts.filter((p) => p.notes?.startsWith('Planned slot, not scheduled yet'))).toHaveLength(5);
    expect(thinkbridgePosts.filter((p) => p.notes?.startsWith('Planned')).map((p) => p.postNo).sort()).toEqual(['21', '22', '23', '33', '34']);
  });

  it('invents no stats and carries no dead website call to action', () => {
    for (const p of thinkbridgePosts) {
      expect(p.stats).toBeUndefined();
      expect(JSON.stringify(p)).not.toContain('thinkbridge.org');
    }
  });
});
