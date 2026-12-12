import { describe, expect, it } from 'vitest';

import { CONNECTORS, CONNECTOR_IDS, connectorToolName, findConnectorTool, isConnectorId } from '../connectors';

describe('the connectors', () => {
  it('are Buffer, Notion and Readwise, and not Google Calendar until it is back', () => {
    expect([...CONNECTOR_IDS]).toEqual(['buffer', 'notion', 'readwise']);
    expect(isConnectorId('google_calendar')).toBe(false);
    expect(Object.keys(CONNECTORS).sort()).toEqual([...CONNECTOR_IDS].sort());
  });

  it('each point at the provider’s own https address and ask for scopes', () => {
    for (const id of CONNECTOR_IDS) {
      const spec = CONNECTORS[id];
      expect(spec.id).toBe(id);
      expect(new URL(spec.url).protocol).toBe('https:');
      expect(spec.scopes.length).toBeGreaterThan(0);
      expect(spec.privacy).toContain('Samwell');
    }
  });

  it('name each tool once, so a name in a turn is one tool', () => {
    const names = CONNECTOR_IDS.flatMap((id) => CONNECTORS[id].tools.map((tool) => connectorToolName(id, tool.name)));
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(findConnectorTool(name)).not.toBeNull();
    expect(findConnectorTool('search_library')).toBeNull();
  });

  it('can write only where it is said, and nothing can delete', () => {
    const writers = CONNECTOR_IDS.flatMap((id) =>
      CONNECTORS[id].tools.filter((tool) => tool.writes).map((tool) => connectorToolName(id, tool.name)),
    ).sort();
    expect(writers).toEqual(['buffer_create_idea', 'buffer_create_post', 'notion_notion-create-pages']);
    for (const id of CONNECTOR_IDS) {
      for (const tool of CONNECTORS[id].tools) expect(tool.name, `${id} ${tool.name}`).not.toMatch(/delete|remove|trash|restore|move|update/);
    }
  });

  it('keep Readwise to reading, though its server will not open a session without write', () => {
    // Readwise refuses a token without all three, so the token is broader than
    // the use. The use is held to reading by what Samwell is given: no tool.
    expect(CONNECTORS.readwise.scopes).toEqual(['openid', 'read', 'write']);
    expect(CONNECTORS.readwise.tools.every((tool) => !tool.writes)).toBe(true);
    expect(CONNECTORS.readwise.tools.map((tool) => tool.name)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/create|update|delete|move|bulk_edit|add_|remove_|set_|export/)]),
    );
  });

  it('require what Readwise requires of a search', () => {
    const search = CONNECTORS.readwise.tools.find((tool) => tool.name === 'readwise_search_highlights')!;
    expect(search.inputSchema.safeParse({}).success).toBe(false);
    expect(search.inputSchema.safeParse({ vector_search_term: 'focus', limit: 5 }).success).toBe(true);
    const documents = CONNECTORS.readwise.tools.find((tool) => tool.name === 'reader_search_documents')!;
    expect(documents.inputSchema.safeParse({}).success).toBe(false);
    expect(documents.inputSchema.safeParse({ query: 'habits' }).success).toBe(true);
  });

  it('let a note be one page, a title and text, and no more', () => {
    const tool = CONNECTORS.notion.tools.find((candidate) => candidate.name === 'notion-create-pages')!;
    const page = { properties: { title: 'Slow reading' }, content: 'Notes.' };
    expect(tool.inputSchema.safeParse({ pages: [page] }).success).toBe(true);
    expect(tool.inputSchema.safeParse({ pages: [page, page] }).success).toBe(false);
    expect(tool.inputSchema.safeParse({ pages: [] }).success).toBe(false);
    // What the reader did not approve is never sent: an extra field is dropped.
    const parsed = tool.inputSchema.parse({ pages: [{ ...page, icon: '🔥' }], is_skill: true });
    expect(parsed).toEqual({ pages: [page] });
  });

  it('use no em dash in anything a reader or the model reads', () => {
    for (const id of CONNECTOR_IDS) {
      const { label, summary, privacy, tools } = CONNECTORS[id];
      expect(JSON.stringify([label, summary, privacy, tools.map((tool) => tool.description)])).not.toContain('—');
    }
  });
});
