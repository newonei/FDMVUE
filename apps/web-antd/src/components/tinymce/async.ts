import { defineAsyncComponent } from 'vue';

// 已保存的表单规则使用这个组件名。
export const tinymceFormComponentName = 'Tinymce';
export const AsyncTinymce = defineAsyncComponent(() => import('./editor.vue'));
