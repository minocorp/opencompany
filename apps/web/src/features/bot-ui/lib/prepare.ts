import type { Spec as RenderSpec } from '@json-render/react';
import { isBuiltIn, type ActionBinding, type Spec } from '@opencompany/protocol/catalog';

const toolPrefix = 'tool:';

export type ToolAction = { elementKey: string; tool: string };

export function readToolAction(action: string): ToolAction | null {
  if (!action.startsWith(toolPrefix)) return null;
  const [elementKey, tool] = action.slice(toolPrefix.length).split(':');
  return elementKey && tool ? { elementKey, tool } : null;
}

const rename = (elementKey: string, binding: ActionBinding) =>
  isBuiltIn(binding.action)
    ? binding
    : { ...binding, action: `${toolPrefix}${elementKey}:${binding.action}` };

export function prepare(spec: Spec): RenderSpec {
  const elements = Object.fromEntries(
    Object.entries(spec.elements).map(([key, element]) => {
      if (!element.on) return [key, { ...element, props: { ...element.props, elementKey: key } }];
      const confirms: Record<string, ActionBinding['confirm']> = {};
      const on = Object.fromEntries(
        Object.entries(element.on).map(([event, bound]) => {
          const bindings = (Array.isArray(bound) ? bound : [bound]).map((binding) => {
            if (binding.confirm) confirms[event] = binding.confirm;
            const renamed = rename(key, binding);
            return { action: renamed.action, ...(renamed.params && { params: renamed.params }) };
          });
          return [event, bindings];
        }),
      );
      return [key, { ...element, on, props: { ...element.props, elementKey: key, confirms } }];
    }),
  );
  return { root: spec.root, elements, state: spec.state ?? {} } as RenderSpec;
}
