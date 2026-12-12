/**
 * Asking for an app that is not here yet: an email to us, opened in the
 * reader's own mail app, so nothing is sent from the phone behind their back.
 *
 * Pure, so the address and the words can be tested without a phone.
 */
export const REQUEST_APP_EMAIL = 'thamsanqa.dev@gmail.com';

const SUBJECT = 'Request an app for Open Citadel';

/** Left for them to fill in. Nothing about them or their phone is put in it. */
const BODY = `Hi,

I would like Samwell to work with this app:

(the app's name)

What I would use it for:

`;

/** The `mailto:` address: ours, with the subject and a few lines to fill in. */
export function requestAppUrl(): string {
  return `mailto:${REQUEST_APP_EMAIL}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(BODY)}`;
}

/** Said in a toast when the phone has no mail app to open. */
export const NO_MAIL_APP = `There is no email app on this phone. Write to ${REQUEST_APP_EMAIL}.`;
