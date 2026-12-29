/** HTML character references, decoded: named ones people actually use, and every numeric one. Pure. */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  copy: "©",
  bull: "•",
};

/** The character with this number, or null where Unicode has none: `fromCodePoint` throws there, and a feed picks the number. */
export function characterOf(code: number): string | null {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : null;
}

/** `&amp;` to `&`, `&#8217;` to its character; anything unknown is left as it was. */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return characterOf(n) ?? whole;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? whole;
  });
}
