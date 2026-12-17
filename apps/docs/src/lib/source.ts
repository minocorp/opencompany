import { loader } from 'fumadocs-core/source';
import { docs } from './docs.ts';

export const source = loader(docs.toFumadocsSource(), { baseUrl: '/docs' });
