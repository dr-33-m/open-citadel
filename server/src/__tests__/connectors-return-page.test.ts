import { describe, expect, it } from 'vitest';

import { appUrlIn, returnPage } from '../connectors/return-page.js';

describe('the page a provider sends the browser back to', () => {
  const address = 'opencitadel-dev://callback/connectors?connector=notion&ticket=a_b-c';

  it('holds the app’s address as a button and as a script, so one of them opens it', () => {
    const page = returnPage(address);
    expect(page).toContain('id="open"');
    expect(page).toContain('location.href=');
    expect(appUrlIn(page)).toBe(address);
  });

  it('escapes the address, so nothing in it can close the tag or the script', () => {
    const hostile = 'opencitadel-dev://x?a="><script>alert(1)</script>&b=</script><img src=x>';
    const page = returnPage(hostile);
    expect(page.match(/<script>/g)).toHaveLength(1);
    expect(page).not.toContain('"><script>');
    expect(page).not.toContain('</script><img');
    expect(appUrlIn(page)).toBe(hostile);
  });

  it('uses no em dash', () => {
    expect(returnPage(address)).not.toContain('—');
  });
});
