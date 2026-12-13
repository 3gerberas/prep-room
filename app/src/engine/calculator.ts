// A small arithmetic parser: no eval, Function constructor, or executable input.
export function calculate(expression: string): number {
  if (expression.length > 200) throw Error('Expression is too long.');
  const source = expression.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√/g, 'sqrt');
  const tokens = source.match(/sqrt|(?:\d+(?:\.\d*)?|\.\d+)|[()+*/-]|\S/g) || [];
  let index = 0,
    depth = 0;
  const value = sum();
  if (index !== tokens.length || !Number.isFinite(value)) throw Error('Check the expression.');
  return Object.is(value, -0) ? 0 : value;
  function sum(): number {
    let a = product();
    while (tokens[index] === '+' || tokens[index] === '-') {
      const op = tokens[index++];
      const b = product();
      a = op === '+' ? a + b : a - b;
    }
    return a;
  }
  function product(): number {
    let a = atom();
    while (tokens[index] === '*' || tokens[index] === '/') {
      const op = tokens[index++];
      const b = atom();
      if (op === '/' && b === 0) throw Error('Cannot divide by zero.');
      a = op === '*' ? a * b : a / b;
    }
    return a;
  }
  function atom(): number {
    if (++depth > 80) throw Error('Expression is too complex.');
    const token = tokens[index++];
    let a: number;
    if (token === '+') a = atom();
    else if (token === '-') a = -atom();
    else if (token === 'sqrt') {
      a = atom();
      if (a < 0) throw Error('Square root needs a nonnegative number.');
      a = Math.sqrt(a);
    } else if (token === '(') {
      a = sum();
      if (tokens[index++] !== ')') throw Error('Close the parentheses.');
    } else if (token && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) a = Number(token);
    else throw Error('Enter a valid arithmetic expression.');
    depth--;
    return a;
  }
}
