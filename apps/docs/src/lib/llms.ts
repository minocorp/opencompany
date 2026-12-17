import { llms } from 'fumadocs-core/source';
import { source } from './source.ts';

const docs = llms(source, {
  renderPage: async (page) =>
    `# ${page.data.title}\n\n${page.data.description}\n\n${await page.data.getText('processed')}`,
});

/** llms.txt and a Markdown copy of every page, for AI apps that read the docs. */
export const files = await Promise.all(
  (await docs.files()).map(async (path) => {
    const response = await docs.serve(path);
    if (!response) throw new Error(`No text for ${path}`);
    return { path, text: await response.text() };
  }),
);
