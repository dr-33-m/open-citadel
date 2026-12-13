/**
 * Who may answer a request that carries an image.
 *
 * The router says it narrows its pool by what a model can do, but promises
 * nothing about images, and a model that cannot see answers a photo with
 * nonsense or an error. So such a request names the models it may go to: the
 * server's own rows that read images and call tools, whose capabilities come
 * from OpenRouter's model list. The retry model is always among them, so the
 * list is never empty (`pickUtilityModel` accepts no model that cannot see).
 *
 * This narrows the router only while a request has an image in it. Adding a
 * model to the server's rows widens it.
 */
import type { CloudModelOption } from 'samwell-shared';

export function modelsThatSee(
  catalogue: readonly Pick<CloudModelOption, 'id' | 'capabilities'>[],
  fallbackModel: string,
): string[] {
  const seeing = catalogue.filter((m) => m.capabilities.includes('vision') && m.capabilities.includes('tools'));
  return [...new Set([...seeing.map((m) => m.id), fallbackModel])];
}
