import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';

import { Verification } from './async';

const load = vi.hoisted(() => Promise.withResolvers<void>());

vi.mock('./index.vue', async () => {
  await load.promise;

  return {
    default: defineComponent({
      props: { mode: String },
      emits: ['onSuccess'],
      setup(props, { emit, expose }) {
        const visible = ref(false);
        expose({
          show: () => {
            visible.value = true;
          },
        });
        return () =>
          visible.value
            ? h(
                'button',
                { onClick: () => emit('onSuccess', props.mode) },
                'Verify',
              )
            : null;
      },
    }),
  };
});

describe('asynchronous verification export', () => {
  it('keeps show callable before loading and forwards props and events', async () => {
    const onSuccess = vi.fn();
    const wrapper = mount(Verification, {
      props: { mode: 'pop' },
      attrs: { onOnSuccess: onSuccess },
    });

    try {
      wrapper.vm.show();
      expect(wrapper.find('button').exists()).toBe(false);

      load.resolve();
      await flushPromises();
      await wrapper.get('button').trigger('click');

      expect(onSuccess).toHaveBeenCalledExactlyOnceWith('pop');
    } finally {
      wrapper.unmount();
    }
  });
});
