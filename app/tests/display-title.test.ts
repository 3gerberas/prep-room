import { describe, expect, it } from 'vitest';
import { displayTitle } from '../src/content/labels';
import { sessionRows } from '../src/engine/sessions';
import { library } from '../src/content/library';
import { createDrill } from '../src/engine/progress';

describe('sets saved with the old wording', () => {
  it('are shown in Title Case without changing what is stored', () => {
    expect(displayTitle('ETS Quant book · Quantitative · Mixed ramp · Data analysis')).toBe(
      'ETS Quant Book · Quantitative · Mixed Ramp · Data Analysis',
    );
    expect(displayTitle('GregMat quizzes · Verbal · Medium')).toBe('GregMat Quizzes · Verbal · Medium');
    expect(displayTitle('All sources · Verbal · Easy · Text completion')).toBe('All Sources · Verbal · Easy · Text Completion');
    expect(displayTitle('ETS Verbal · Text Completion · Set 1 (Easy) (shuffled)')).toBe(
      'ETS Verbal · Text Completion · Set 1 (Easy) (Shuffled)',
    );
    expect(displayTitle('Focused retry')).toBe('Focused Retry');
  });
  it('leave new wording and other text alone', () => {
    const modern = 'ETS Verbal Book · Verbal · Mixed Ramp · Reading Comprehension';
    expect(displayTitle(modern)).toBe(modern);
    expect(displayTitle('Practice Test 1')).toBe('Practice Test 1');
  });
  it('show the new wording in My Sessions rows while the saved record keeps its title', () => {
    const drill = createDrill(
      Object.values(library.sections)[0]
        .positions.slice(0, 2)
        .map(p => p.id),
      library,
      undefined,
      undefined,
      { title: 'ETS Verbal book · Verbal · Easy · Text completion' },
    );
    const [row] = sessionRows({ attempts: [], exams: [], drills: [drill] }, library);
    expect(row.title).toBe('ETS Verbal Book · Verbal · Easy · Text Completion');
    expect(drill.title).toBe('ETS Verbal book · Verbal · Easy · Text completion');
  });
});
