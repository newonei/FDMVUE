import {
  defineAsyncComponent,
  defineComponent,
  h,
  shallowRef,
  watch,
} from 'vue';

const AsyncVerification = defineAsyncComponent(async () => {
  const { default: component } = await import('./index.vue');
  return component;
});
type VerificationInstance = InstanceType<typeof AsyncVerification>;
type VerificationAction = (verification: VerificationInstance) => void;

export const Verification = defineComponent({
  name: 'Verification',
  inheritAttrs: false,
  setup(_, { attrs, expose, slots }) {
    const verification = shallowRef<VerificationInstance>();
    const pending: VerificationAction[] = [];

    function run(action: VerificationAction) {
      if (verification.value) {
        action(verification.value);
      } else {
        pending.push(action);
      }
    }

    watch(verification, (instance) => {
      if (instance) {
        pending.splice(0).forEach((action) => action(instance));
      }
    });

    expose({
      onClose: () => run((instance) => instance.onClose()),
      onError: (error: unknown) => run((instance) => instance.onError(error)),
      onReady: (value: unknown) => run((instance) => instance.onReady(value)),
      onSuccess: (data: unknown) => run((instance) => instance.onSuccess(data)),
      refresh: () => run((instance) => instance.refresh()),
      show: () => run((instance) => instance.show()),
    });

    return () => h(AsyncVerification, { ...attrs, ref: verification }, slots);
  },
}) as typeof AsyncVerification;
