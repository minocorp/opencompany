import { z } from 'zod';

export const catalogVersion = 'opencompany/1';

export const limits = { elements: 50, bytes: 16 * 1024 } as const;

const StatePath = z.string().regex(/^(\/[^/]*)*$/, 'Use a JSON Pointer such as /reason');

const StateValue = z.object({ $state: StatePath }).strict();

const BoundValue = z.object({ $bindState: StatePath }).strict();

const Template = z.object({ $template: z.string().max(2000) }).strict();

const dynamic = <Schema extends z.ZodType>(schema: Schema) =>
  z.union([schema, StateValue, Template]);

const Label = dynamic(z.string().trim().min(1).max(200));

const Markdown = dynamic(z.string().max(4000));

const Url = z.url({ protocol: /^https$/ }).max(2000);

export const localActions = ['setState', 'pushState', 'removeState', 'validateForm'] as const;

export const linkAction = 'openUrl';

const Confirm = z.object({
  title: z.string().min(1).max(200),
  message: z.string().max(1000),
  confirmLabel: z.string().max(50).optional(),
  cancelLabel: z.string().max(50).optional(),
  variant: z.enum(['default', 'danger']).optional(),
});

const ParameterValue = z.union([z.json(), StateValue]);

export const ActionBinding = z.object({
  action: z.string().min(1).max(64),
  params: z.record(z.string(), ParameterValue).optional(),
  confirm: Confirm.optional(),
});

export type ActionBinding = z.infer<typeof ActionBinding>;

const Bindings = z.union([ActionBinding, z.array(ActionBinding).min(1).max(5)]);

const Allowed = z.object({
  userIds: z.array(z.uuid()).max(50).optional(),
  roles: z
    .array(z.enum(['admin', 'member']))
    .min(1)
    .optional(),
  excludeRequester: z.boolean().optional(),
});

const Option = z.object({ label: z.string().min(1).max(100), value: z.string().max(200) });

const input = {
  label: Label,
  required: z.boolean().optional(),
  description: z.string().max(300).optional(),
};

export const components = {
  Card: {
    description: 'A bordered group with an optional title. Holds any children.',
    container: true,
    props: z.object({ title: Label.optional(), description: Markdown.optional() }),
  },
  Text: {
    description: 'Markdown text.',
    container: false,
    props: z.object({ text: Markdown }),
  },
  Fields: {
    description: 'Label and value pairs laid out in two columns.',
    container: false,
    props: z.object({
      fields: z
        .array(z.object({ label: Label, value: Markdown }))
        .min(1)
        .max(20),
    }),
  },
  Image: {
    description: 'An https image. alt describes it for screen readers.',
    container: false,
    props: z.object({
      url: Url,
      alt: z.string().min(1).max(300),
      width: z.number().int().min(1).max(4096).optional(),
      height: z.number().int().min(1).max(4096).optional(),
    }),
  },
  Context: {
    description: 'Small muted text for secondary details.',
    container: false,
    props: z.object({ text: Markdown }),
  },
  Divider: {
    description: 'A horizontal rule.',
    container: false,
    props: z.object({}),
  },
  Actions: {
    description: 'A row of buttons that wraps on narrow screens.',
    container: true,
    props: z.object({}),
  },
  Button: {
    description:
      'Runs its press binding. Bind press to one of your tools to call it with params as arguments, to openUrl with { url }, or to a local state action. once: only the first press reaches you. allowed: who may press.',
    container: false,
    events: ['press'],
    props: z.object({
      label: Label,
      style: z.enum(['default', 'primary', 'danger']).optional(),
      disabled: dynamic(z.boolean()).optional(),
      once: z.boolean().optional(),
      allowed: Allowed.optional(),
    }),
  },
  TextInput: {
    description: 'A text field. Bind value to state with { "$bindState": "/path" }.',
    container: false,
    props: z.object({
      ...input,
      value: BoundValue,
      placeholder: z.string().max(200).optional(),
      multiline: z.boolean().optional(),
      maxLength: z.number().int().min(1).max(4000).optional(),
    }),
  },
  Checkbox: {
    description: 'A checkbox. Bind checked to state.',
    container: false,
    props: z.object({ ...input, checked: BoundValue }),
  },
  Select: {
    description:
      'Pick from options, or from people, channels, issues or teams in the workspace. The value is an id for those sources.',
    container: false,
    props: z
      .object({
        ...input,
        value: BoundValue,
        source: z.enum(['options', 'members', 'channels', 'issues', 'teams']).default('options'),
        options: z.array(Option).max(100).optional(),
        multiple: z.boolean().optional(),
        placeholder: z.string().max(200).optional(),
      })
      .refine((props) => props.source !== 'options' || props.options?.length, {
        message: 'List options when source is options',
        path: ['options'],
      }),
  },
  DateTimeInput: {
    description: 'A date or a date and time. The value is an ISO 8601 string.',
    container: false,
    props: z.object({
      ...input,
      value: BoundValue,
      kind: z.enum(['date', 'datetime']).default('date'),
    }),
  },
  Form: {
    description: 'Groups inputs. Bind a submit Button to validateForm then your tool.',
    container: true,
    props: z.object({ title: Label.optional() }),
  },
} as const satisfies Record<
  string,
  { description: string; container: boolean; events?: string[]; props: z.ZodType }
>;

export type ComponentType = keyof typeof components;

const Condition: z.ZodType = z.lazy(() =>
  z.union([
    z.boolean(),
    StateValue,
    z.object({ $state: StatePath, eq: z.json().optional(), neq: z.json().optional() }).strict(),
    z.object({ and: z.array(Condition).min(1).max(10) }).strict(),
    z.object({ or: z.array(Condition).min(1).max(10) }).strict(),
    z.object({ not: Condition }).strict(),
  ]),
);

const ElementKey = z.string().regex(/^[\w-]{1,64}$/, 'Use up to 64 letters, digits, - or _');

const Element = z.object({
  type: z.string(),
  props: z.record(z.string(), z.unknown()).default({}),
  children: z.array(ElementKey).max(limits.elements).optional(),
  visible: Condition.optional(),
  on: z.record(z.string(), Bindings).optional(),
});

export type Element = z.infer<typeof Element>;

export const Spec = z
  .object({
    root: ElementKey,
    elements: z.record(ElementKey, Element),
    state: z.record(z.string(), z.json()).optional(),
  })
  .superRefine((spec, context) => {
    const keys = Object.keys(spec.elements);
    if (keys.length > limits.elements)
      context.addIssue({
        code: 'custom',
        message: `Use at most ${limits.elements} elements`,
        path: ['elements'],
      });
    if (!spec.elements[spec.root])
      context.addIssue({ code: 'custom', message: 'root names no element', path: ['root'] });
    const reached = new Set<string>();
    const visit = (key: string, trail: string[]) => {
      if (trail.includes(key)) {
        context.addIssue({
          code: 'custom',
          message: 'Elements form a cycle',
          path: ['elements', key],
        });
        return;
      }
      if (reached.has(key)) return;
      reached.add(key);
      for (const child of spec.elements[key]?.children ?? []) visit(child, [...trail, key]);
    };
    visit(spec.root, []);
    for (const [key, element] of Object.entries(spec.elements)) {
      const path = ['elements', key];
      const component = components[element.type as ComponentType];
      if (!component) {
        context.addIssue({
          code: 'custom',
          message: `Unknown component ${element.type}`,
          path: [...path, 'type'],
        });
        continue;
      }
      const props = component.props.safeParse(element.props);
      if (!props.success)
        for (const issue of props.error.issues)
          context.addIssue({
            code: 'custom',
            message: issue.message,
            path: [...path, 'props', ...issue.path],
          });
      if (element.children?.length && !component.container)
        context.addIssue({
          code: 'custom',
          message: `${element.type} cannot have children`,
          path: [...path, 'children'],
        });
      for (const child of element.children ?? [])
        if (!spec.elements[child])
          context.addIssue({
            code: 'custom',
            message: `No element ${child}`,
            path: [...path, 'children'],
          });
      const events: readonly string[] = 'events' in component ? component.events : [];
      for (const event of Object.keys(element.on ?? {}))
        if (!events.includes(event))
          context.addIssue({
            code: 'custom',
            message: `${element.type} has no ${event} event`,
            path: [...path, 'on', event],
          });
      if (!reached.has(key))
        context.addIssue({ code: 'custom', message: 'Nothing leads to this element', path });
    }
  });

export type Spec = z.infer<typeof Spec>;

export const Ui = z.object({ catalog: z.literal(catalogVersion), spec: Spec });

export type Ui = z.infer<typeof Ui>;

export function bindingsOf(element: Element, event: string): ActionBinding[] {
  const bound = element.on?.[event];
  if (!bound) return [];
  return Array.isArray(bound) ? bound : [bound];
}

export function toolsBoundIn(spec: Spec) {
  const found: { elementKey: string; tool: string }[] = [];
  for (const [elementKey, element] of Object.entries(spec.elements))
    for (const event of Object.keys(element.on ?? {}))
      for (const binding of bindingsOf(element, event))
        if (!isBuiltIn(binding.action)) found.push({ elementKey, tool: binding.action });
  return found;
}

export function isBuiltIn(action: string) {
  return action === linkAction || (localActions as readonly string[]).includes(action);
}

export function describeCatalog() {
  const lines = [
    `UI specs use the ${catalogVersion} catalog: { "root": key, "elements": { key: { "type", "props", "children"?, "visible"?, "on"? } }, "state"? }.`,
    `Up to ${limits.elements} elements and ${limits.bytes / 1024} KB. Text props accept { "$state": "/path" } or { "$template": "Hi \${/name}" }.`,
    'Actions: one of your tools by name (params become its arguments), openUrl { url }, or setState, pushState, removeState, validateForm.',
    'Components:',
  ];
  for (const [name, component] of Object.entries(components)) {
    const shape = z.toJSONSchema(component.props, { unrepresentable: 'any' });
    lines.push(
      `- ${name}: ${component.description} props ${JSON.stringify(shape.properties ?? {})}`,
    );
  }
  return lines.join('\n');
}
