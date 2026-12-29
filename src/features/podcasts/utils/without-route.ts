/**
 * A stack's state with one screen taken out from wherever it is.
 *
 * `index` is the focused screen, and it is not always the last: a stack keeps
 * preloaded screens after it. So the focus is moved down only when the screen
 * taken out sat at or under it, which leaves the same screen on show.
 */
export function withoutRoute<S extends { index: number; routes: readonly { key: string }[] }>(
  state: S,
  key: string
): S {
  const at = state.routes.findIndex((route) => route.key === key);
  if (at === -1) return state;
  return {
    ...state,
    routes: state.routes.filter((route) => route.key !== key),
    index: Math.max(0, at <= state.index ? state.index - 1 : state.index),
  };
}
