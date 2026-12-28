type Tree = { readonly children?: ArrayLike<Tree> };

/** Far deeper than any page a person wrote. */
export const MAX_NESTING = 500;

/**
 * Whether a parsed page nests deeper than `most`. Reading one is recursive, so
 * a page made to nest thousands deep holds the app's one thread for many
 * seconds, or runs out of stack. Walked level by level, so this does not. Pure.
 */
export function deeperThan(root: Tree, most = MAX_NESTING): boolean {
  let level: Tree[] = [root];
  for (let depth = 0; depth <= most; depth += 1) {
    level = level.flatMap((node) => Array.from(node.children ?? []));
    if (level.length === 0) return false;
  }
  return true;
}
