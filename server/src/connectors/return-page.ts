/**
 * The page the browser lands on when a provider sends it back to us.
 *
 * It used to be a bare redirect to the app's own address (`opencitadel://...`).
 * Chrome will not always follow one: after a provider's consent form it can
 * decline to open an app from a redirect, and the sign-in sat there with the
 * loading bar stuck, until a second try found the state already used. A page
 * can do what a redirect cannot: it tries the address at once, and shows a
 * button, which is a tap and so is allowed to open the app.
 *
 * `appUrl` is ours: a scheme from `CONNECTOR_RETURN_SCHEMES`, a fixed path and
 * a query we built, never anything the provider said. It is escaped all the
 * same, for the attribute and for the script.
 */
const escapeAttribute = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A string as JavaScript, safe inside a script element. */
const asScript = (value: string) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, '');

export function returnPage(appUrl: string): string {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Open Citadel</title>
<body style="font:17px/1.5 system-ui,sans-serif;padding:32px;max-width:32rem;margin:auto">
<h1 style="font-size:22px">Back to Open Citadel</h1>
<p>If it does not open by itself, tap the button.</p>
<p><a id="open" href="${escapeAttribute(appUrl)}" style="display:inline-block;padding:14px 24px;background:#111;color:#fff;text-decoration:none">Open Open Citadel</a></p>
<script>setTimeout(function(){location.href=${asScript(appUrl)}},50)</script>`;
}

/** The app address in a page `returnPage` made, for a test to follow. */
export function appUrlIn(html: string): string | null {
  const found = /id="open" href="([^"]*)"/.exec(html);
  return found ? found[1]!.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>') : null;
}
