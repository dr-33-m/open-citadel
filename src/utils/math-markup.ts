/**
 * Maths in Samwell's replies, put the way the markdown view reads it.
 *
 * The view (`react-native-enriched-markdown`) draws `$...$` as typeset maths.
 * Models write it three ways: `\( ... \)` and `\[ ... \]` (which markdown
 * reads as escaped brackets and prints raw, backslashes and all) and `$...$`
 * or `$$...$$`. All of them become `$...$`: inline maths is the one form the
 * view draws in every flavour, and a display formula on a line of its own
 * stays on its own line.
 *
 * A dollar sign is also money. With maths on, `$5 and $10` would be read as a
 * formula, so a `$` that does not open and close something mathematical is
 * escaped and printed as a dollar sign.
 *
 * Code is left alone. Pure, so it can be tested on its own.
 */

/** Fenced blocks, then inline code: the parts nothing below may touch. */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;

const squash = (formula: string) => formula.replace(/\s+/g, ' ').trim();

/** `\[ ... \]` and `\( ... \)` and `$$ ... $$`, as `$...$`. */
function toInlineMath(text: string): string {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, formula: string) => `$${squash(formula)}$`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, formula: string) => `$${squash(formula)}$`)
    .replace(/(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$/g, (_, formula: string) => `$${squash(formula)}$`);
}

/**
 * Whether what sits between two dollar signs is a formula: it has a command,
 * a script, a brace, an operator, or is one short name such as `x` or `p_1`.
 * "5 and " is money.
 */
function isFormula(inside: string): boolean {
  if (/[\\^_{}=<>+*/|]/.test(inside)) return true;
  return /^[A-Za-z][A-Za-z0-9]{0,2}$/.test(inside);
}

/** Every `$` that is not the edge of a formula, as `\$`. */
function escapeMoney(text: string): string {
  const pair = /(?<!\\)\$(?![\s$])([^$\n]+?)(?<![\s\\])\$(?!\d)/g;
  let out = '';
  let last = 0;
  for (const match of text.matchAll(pair)) {
    const at = match.index;
    out += text.slice(last, at).replace(/(?<!\\)\$/g, '\\$');
    out += isFormula(match[1]!) ? match[0] : match[0].replace(/(?<!\\)\$/g, '\\$');
    last = at + match[0].length;
  }
  return out + text.slice(last).replace(/(?<!\\)\$/g, '\\$');
}

/** The reply as the markdown view should be given it. */
export function normalizeMath(markdown: string): string {
  if (!markdown.includes('$') && !markdown.includes('\\')) return markdown;
  return markdown
    .split(CODE)
    .map((part, index) => (index % 2 === 1 ? part : escapeMoney(toInlineMath(part))))
    .join('');
}
