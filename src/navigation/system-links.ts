/*
 * Addresses the system opens the app with that are not routes.
 *
 * Kept apart from anything that imports React Native, since the router's
 * `+native-intent` reads this before the app has rendered.
 */

/**
 * What a tap on the media notification opens the app with. Set in the patch
 * to `@rntp/player` (its `sessionActivity` intent): the library's own intent
 * only brings the app forward and says nothing about why.
 */
const PLAYER_NOTIFICATION_LINK = 'trackplayer://notification.click';

/** Whether the app was opened, or brought forward, by a tap on the media notification. */
export function isPlayerNotificationLink(url: string | null | undefined): boolean {
  return !!url && url.startsWith(PLAYER_NOTIFICATION_LINK);
}

/**
 * Where a Home Screen widget sends a tap that is not a route: the Samwell
 * page, or Compass on it. Both are pages of the hub's pager, not screens the
 * router can push (`stores/hub`), so `+native-intent` sends the router to the
 * hub and `useWidgetLinks` turns the pager. Written as `opencitadel:///widget/<page>`.
 */
export const WIDGET_PAGES = ['samwell', 'compass'] as const;
export type WidgetPage = (typeof WIDGET_PAGES)[number];

const WIDGET_PATH = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:\/\/)?\/*widget\/([a-z]+)/;

/** The hub page a widget link asks for, or null for any other link. */
export function widgetPageOf(url: string | null | undefined): WidgetPage | null {
  const page = url ? WIDGET_PATH.exec(url)?.[1] : undefined;
  return (WIDGET_PAGES as readonly string[]).includes(page ?? '') ? (page as WidgetPage) : null;
}
