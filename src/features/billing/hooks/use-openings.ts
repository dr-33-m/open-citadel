import React from 'react';

/**
 * How many times a sheet has been opened: zero until the first, then one more
 * with each. A sheet that builds its body from this (`key={openings}`) draws
 * nothing until it is first asked for, and is fresh at every opening, so the
 * choice made last time, and a purchase already reported, are not carried.
 */
export function useOpenings(visible: boolean): number {
  const [state, setState] = React.useState({ count: visible ? 1 : 0, wasVisible: visible });
  if (visible !== state.wasVisible) setState({ count: visible ? state.count + 1 : state.count, wasVisible: visible });
  return state.count;
}
