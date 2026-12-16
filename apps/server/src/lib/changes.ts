export const sameJson = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

export function diffFields<Row, Field extends keyof Row & string>(
  before: Row,
  after: Row,
  fields: readonly Field[],
) {
  return fields.flatMap((field) =>
    sameJson(before[field], after[field]) ? [] : [{ field, from: before[field], to: after[field] }],
  );
}
