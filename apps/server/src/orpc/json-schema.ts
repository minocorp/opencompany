import { ZodToJsonSchemaConverter } from '@orpc/zod';

type Condition = ZodToJsonSchemaConverter['condition'];

/** Describes dates, which the default converter cannot: one date leaves its whole schema out. */
export const converter = new ZodToJsonSchemaConverter({ cache: true });

const isInput: Condition = (schema, direction) =>
  direction === 'input' && converter.condition(schema, direction);

/** For MCP: output schemas would add half a megabyte to the tool list every AI app loads. */
export const inputConverter = {
  condition: isInput,
  convert: converter.convert.bind(converter),
};
