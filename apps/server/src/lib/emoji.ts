import { z } from 'zod';

export const Emoji = z.string().regex(/^\p{RGI_Emoji}$/v, 'Use a single emoji');
