import { orphanNoticeDescription, stripOrphanNotice } from '../../../../services/sync/orphans/orphan-notice';

describe('orphanNoticeDescription', () => {
  it('names the time of the removal on this device and that the task is now orphaned', () => {
    const description = orphanNoticeDescription('mt-a1b2c3d4', new Date(2026, 0, 15, 20, 5).getTime());

    expect(description).toContain('Mirror Tasks');
    expect(description.toLowerCase()).toContain('orphaned');
    expect(description).toContain('2026-01-15 20:05');
  });

  it('still embeds the block id, so a re-link lookup keeps finding this task', () => {
    const description = orphanNoticeDescription('mt-a1b2c3d4', Date.now());

    expect(description).toContain('^mt-a1b2c3d4');
  });

  it('keeps whatever user-authored description text the task already carried', () => {
    const description = orphanNoticeDescription('mt-a1b2c3d4', Date.now(), 'Oat milk, not regular');

    expect(description).toContain('Oat milk, not regular');
    expect(description.toLowerCase()).toContain('orphaned');
  });
});

describe('stripOrphanNotice', () => {
  it('leaves text with no notice untouched', () => {
    expect(stripOrphanNotice('Oat milk, not regular')).toBe('Oat milk, not regular');
  });

  it('removes a bare notice entirely', () => {
    const notice = orphanNoticeDescription('mt-a1', Date.now());
    const withoutFooter = notice.replace(/\n\nMirror Tasks ID: \^mt-a1$/, '');

    expect(stripOrphanNotice(withoutFooter)).toBe('');
  });

  it('removes every notice there is, whatever text stands around them', () => {
    const notice = orphanNoticeDescription('mt-a1', Date.now()).split('\n')[0];

    expect(stripOrphanNotice(`Above\n\n${notice}\n\nBetween\n\n${notice}\n\nBelow`)).toBe('Above\nBetween\nBelow');
  });

  it('recovers user text placed before the notice, dropping the blank line between them', () => {
    const notice = orphanNoticeDescription('mt-a1', Date.now(), 'Oat milk, not regular');
    const withoutFooter = notice.replace(/\n\nMirror Tasks ID: \^mt-a1$/, '');

    expect(stripOrphanNotice(withoutFooter)).toBe('Oat milk, not regular');
  });
});
