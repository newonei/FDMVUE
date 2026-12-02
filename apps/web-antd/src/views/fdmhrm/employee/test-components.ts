import { defineComponent, h } from 'vue';

import { vi } from 'vitest';

export function testComponents() {
  const box = defineComponent(
    (_, { slots }) =>
      () =>
        h('div', slots.default?.()),
  );
  const field = defineComponent({
    props: ['value'],
    emits: ['update:value', 'press-enter'],
    setup:
      (p, { emit }) =>
      () =>
        h('input', {
          value: p.value ?? '',
          onInput: (e: Event) =>
            emit('update:value', (e.target as HTMLInputElement).value),
        }),
  });
  const button = defineComponent(
    (_, { slots, attrs }) =>
      () =>
        h('button', attrs, slots.default?.()),
  );
  return {
    Tabs: defineComponent({
      emits: ['change'],
      setup(_, { emit, slots }) {
        return () =>
          h(
            'nav',
            slots
              .default?.()
              .map((pane) =>
                h(
                  'button',
                  { onClick: () => emit('change', pane.key) },
                  String(pane.props?.tab ?? ''),
                ),
              ),
          );
      },
    }),
    TabPane: box,
    RadioButton: box,
    RadioGroup: defineComponent({
      props: ['value'],
      emits: ['update:value'],
      setup:
        (p, { emit, slots }) =>
        () =>
          h(
            'select',
            {
              value: p.value,
              onChange: (e: Event) =>
                emit('update:value', (e.target as HTMLSelectElement).value),
            },
            slots
              .default?.()
              .map((radio) =>
                h(
                  'option',
                  { value: radio.props?.value },
                  String(radio.props?.value),
                ),
              ),
          ),
    }),
    Card: box,
    Space: box,
    Form: box,
    Spin: box,
    Tag: box,
    Empty: box,
    Input: field,
    Textarea: field,
    DatePicker: field,
    Button: button,
    message: { success: vi.fn() },
    Checkbox: defineComponent({
      props: ['checked', 'disabled'],
      emits: ['update:checked', 'change'],
      setup:
        (p, { emit, slots }) =>
        () =>
          h('label', [
            h('input', {
              type: 'checkbox',
              checked: p.checked,
              disabled: p.disabled,
              onChange: (e: Event) => {
                emit('update:checked', (e.target as HTMLInputElement).checked);
                emit('change', e);
              },
            }),
            slots.default?.(),
          ]),
    }),
    FormItem: defineComponent({
      props: ['label'],
      setup:
        (p, { slots }) =>
        () =>
          h('div', { 'data-field': p.label }, [p.label, slots.default?.()]),
    }),
    Alert: defineComponent({
      props: ['message'],
      setup:
        (p, { slots }) =>
        () =>
          h('aside', [p.message, slots.action?.()]),
    }),
    Drawer: defineComponent({
      props: { open: Boolean },
      setup:
        (p, { slots }) =>
        () =>
          p.open ? h('article', slots.default?.()) : null,
    }),
    Modal: defineComponent({
      emits: ['ok', 'cancel'],
      setup:
        (_, { emit, slots }) =>
        () =>
          h('section', { role: 'dialog' }, [
            slots.default?.(),
            h('button', { onClick: () => emit('ok') }, '确认保存'),
            h('button', { onClick: () => emit('cancel') }, '取消'),
          ]),
    }),
    Select: defineComponent({
      props: ['value', 'options', 'fieldNames', 'disabled'],
      emits: ['update:value', 'change', 'dropdown-visible-change'],
      setup:
        (p, { emit }) =>
        () =>
          h(
            'select',
            {
              value: p.value ?? '',
              disabled: p.disabled,
              onFocus: () => emit('dropdown-visible-change', true),
              onChange: (e: Event) => {
                const v = Number((e.target as HTMLSelectElement).value);
                emit('update:value', v || undefined);
                emit('change', v || undefined);
              },
            },
            [
              h('option', { value: '' }, '请选择'),
              ...(p.options ?? []).map((o: Record<string, number | string>) =>
                h(
                  'option',
                  { value: o[p.fieldNames?.value ?? 'value'] },
                  o[p.fieldNames?.label ?? 'label'],
                ),
              ),
            ],
          ),
    }),
    Table: defineComponent({
      props: ['dataSource', 'columns'],
      setup:
        (p, { slots }) =>
        () =>
          h(
            'table',
            p.dataSource.map((record: object) =>
              h(
                'tr',
                p.columns.map((column: object) =>
                  h('td', slots.bodyCell?.({ column, record })),
                ),
              ),
            ),
          ),
    }),
  };
}
