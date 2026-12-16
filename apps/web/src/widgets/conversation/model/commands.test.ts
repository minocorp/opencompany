import { describe, expect, it } from 'vite-plus/test';
import { parseArguments, type CommandOption } from './commands.ts';

const option = (name: string, type: CommandOption['type']): CommandOption => ({
  name,
  description: '',
  type,
  required: true,
  choices: [],
});

const known = new Map([['ENG-1200', 'issue-1200']]);
const resolvers = { issueId: async (identifier: string) => known.get(identifier) };

describe('parseArguments', () => {
  it('resolves a typed issue the cache has never loaded', async () => {
    const values = await parseArguments(
      [option('issue', 'issue'), option('note', 'string')],
      'eng-1200 ship it',
      resolvers,
    );
    expect(values).toEqual({ issue: 'issue-1200', note: 'ship it' });
  });

  it('stops at an issue it cannot find', async () => {
    expect(await parseArguments([option('issue', 'issue')], 'ENG-1', resolvers)).toEqual({});
  });

  it('does not look up words that are not identifiers', async () => {
    const asked: string[] = [];
    const values = await parseArguments([option('issue', 'issue')], 'login', {
      issueId: async (identifier) => {
        asked.push(identifier);
        return undefined;
      },
    });
    expect(values).toEqual({});
    expect(asked).toEqual([]);
  });
});
