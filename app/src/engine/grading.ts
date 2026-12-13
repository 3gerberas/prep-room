import type { AnswerKey, Grade, Question, Response, Section, Attempt, Library } from '../content/types';

const gcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};
export function decimal(value: string, integerOnly = false): [bigint, bigint] | null {
  const text = value.trim().replace(/\u2212/g, '-');
  if (text.length > 80 || !(integerOnly ? /^[+-]?\d+$/ : /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/).test(text)) return null;
  const negative = text.startsWith('-');
  const unsigned = text.replace(/^[+-]/, '');
  const [whole, fraction = ''] = unsigned.split('.');
  const n = BigInt((whole || '0') + fraction) * (negative ? -1n : 1n);
  const d = 10n ** BigInt(fraction.length);
  const g = gcd(n, d);
  return [n / g, d / g];
}
const result = (status: Grade['status'], message?: string): Grade => ({ status, correct: status === 'correct', message });
export function grade(question: Question, key: AnswerKey, response?: Response): Grade {
  if (!response) return result('unanswered');
  if (question.type === 'numeric_entry') {
    if (response.kind !== 'numeric') return result('invalid');
    const length = question.entryFormat === 'fraction' ? 2 : 1;
    if (response.values.length !== length) return result('invalid');
    const values = response.values.map(v => v.trim());
    if (values.every(v => !v)) return result('unanswered');
    if (values.some(v => !v)) return result('incomplete', 'Complete both fraction fields.');
    const parsed = values.map(v => decimal(v, length === 2));
    if (parsed.some(v => !v))
      return result('invalid', length === 2 ? 'Use whole numbers for the numerator and denominator.' : 'Enter an integer or decimal.');
    let [n, d] = parsed[0]!;
    if (length === 2) {
      const [n2, d2] = parsed[1]!;
      if (!n2) return result('invalid', 'The denominator cannot be zero.');
      n *= d2;
      d *= n2;
    }
    if (!key.rational) return result('invalid');
    return result(n * BigInt(key.rational.denominator) === BigInt(key.rational.numerator) * d ? 'correct' : 'incorrect');
  }
  if (question.type === 'multi_blank' || question.type === 'synonym_pairs') {
    if (response.kind !== 'blanks') return result('invalid');
    const allowed = new Set(question.blanks.map(b => b.id));
    if (Object.keys(response.values).some(k => !allowed.has(k))) return result('invalid');
    const selected = question.blanks.map(b => response.values[b.id] || '');
    if (selected.every(v => !v)) return result('unanswered');
    if (selected.some(v => !v)) return result('incomplete', 'Choose an answer for every blank.');
    if (question.blanks.some(b => !b.choices.some(c => c.id === response.values[b.id]))) return result('invalid');
    return result(question.blanks.every(b => response.values[b.id] === key.selections?.[b.id]) ? 'correct' : 'incorrect');
  }
  if (response.kind !== 'choices') return result('invalid');
  if (!response.selected.length) return result('unanswered');
  if (
    new Set(response.selected).size !== response.selected.length ||
    response.selected.some(id => !question.choices.some(c => c.id === id))
  )
    return result('invalid');
  if (question.type !== 'multiple_select' && response.selected.length !== 1) return result('invalid');
  const expected = key.choiceIds || [];
  return result(
    response.selected.length === expected.length && response.selected.every(id => expected.includes(id)) ? 'correct' : 'incorrect',
  );
}
export function sectionResults(section: Section, attempt: Attempt, data: Library) {
  const grades = Object.fromEntries(
    section.positions.map(p => [p.id, grade(data.questions[p.questionId], data.answers[p.questionId], attempt.responses[p.id])]),
  );
  const correct = Object.values(grades).filter(g => g.correct).length;
  return { grades, correct, total: section.positions.length, percent: Math.round((correct / section.positions.length) * 100) };
}
export function hasResponse(response?: Response): boolean {
  if (!response) return false;
  if (response.kind === 'choices') return response.selected.length > 0;
  return Object.values(response.values).some(v => v.trim().length > 0);
}
