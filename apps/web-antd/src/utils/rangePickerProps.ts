import dayjs from 'dayjs';

import { $t } from '#/locales';

/** 时间段选择器拓展 */
export function getRangePickerDefaultProps(today = dayjs()) {
  return {
    // 设置日期格式，为数组时支持多格式匹配，展示以第一个为准。配置参考 dayjs，支持自定义格式
    format: 'YYYY-MM-DD HH:mm:ss',
    // 绑定值的格式，对 value、defaultValue、defaultPickerValue 起作用。不指定则绑定值为 dayjs 对象
    valueFormat: 'YYYY-MM-DD HH:mm:ss',
    // 输入框提示文字
    placeholder: [
      $t('utils.rangePicker.beginTime'),
      $t('utils.rangePicker.endTime'),
    ],
    // 快捷时间范围
    presets: [
      {
        label: $t('utils.rangePicker.today'),
        value: [today.startOf('day'), today.endOf('day')],
      },
      {
        label: $t('utils.rangePicker.last7Days'),
        value: [today.subtract(7, 'day').startOf('day'), today.endOf('day')],
      },
      {
        label: $t('utils.rangePicker.last30Days'),
        value: [today.subtract(30, 'day').startOf('day'), today.endOf('day')],
      },
      {
        label: $t('utils.rangePicker.yesterday'),
        value: [
          today.subtract(1, 'day').startOf('day'),
          today.subtract(1, 'day').endOf('day'),
        ],
      },
      {
        label: $t('utils.rangePicker.thisWeek'),
        value: [today.startOf('week'), today.endOf('day')],
      },
      {
        label: $t('utils.rangePicker.thisMonth'),
        value: [today.startOf('month'), today.endOf('day')],
      },
      {
        label: $t('utils.rangePicker.lastWeek'),
        value: [today.subtract(1, 'week').startOf('day'), today.endOf('day')],
      },
    ],
    showTime: {
      defaultValue: [
        dayjs('00:00:00', 'HH:mm:ss'),
        dayjs('23:59:59', 'HH:mm:ss'),
      ],
      format: 'HH:mm:ss',
    },
  };
}
