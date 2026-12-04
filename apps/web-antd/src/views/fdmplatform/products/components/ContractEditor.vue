<script setup lang="ts">
import type { SalesCharge } from '../feedback-model';

import type {
  Access,
  Contract,
  ContractAttachment,
  ContractItem,
  Directory,
  MasterRecord,
  ReceiptAccountSnapshot,
} from '#/api/fdmplatform';
import type { ContractBoardRow } from '#/api/fdmplatform/contract-board';
import type { Customer } from '#/api/fdmplatform/customers';
import type { ApprovalCustomization } from '#/api/fdmplatform/document-approval';
import type { Product, TaxBasis } from '#/api/fdmplatform/products';

import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';

import { ArrowDown, ArrowUp, GripVertical } from '@vben/icons';

import {
  Alert,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Empty,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Space,
  Switch,
  Table,
  Tag,
} from 'ant-design-vue';
import BigNumber from 'bignumber.js';

import {
  contractAction,
  deleteAttachment,
  downloadAttachment,
  getAccess,
  getAttachments,
  getContract,
  newIdempotencyKey,
} from '#/api/fdmplatform';
import { getContractBoard } from '#/api/fdmplatform/contract-board';
import { getCustomer, getCustomers } from '#/api/fdmplatform/customers';
import { resolveProducts } from '#/api/fdmplatform/products';
import {
  attachmentSize,
  submissionFilesError,
} from '#/api/fdmplatform/submission-files';
import {
  contractActionWithAttachments,
  createContractWithAttachments,
} from '#/api/fdmplatform/submissions';
import { FdmResizableDrawer } from '#/components/fdm-resizable-drawer';

import { attachmentTime } from '../../components/attachment-preview';
import { contractAttachmentCategories } from '../../components/contract-files';
import ContractActivationApproval from '../../components/ContractActivationApproval.vue';
import CreationAttachments from '../../components/CreationAttachments.vue';
import FilePreviewButton from '../../components/FilePreviewButton.vue';
import RemoteMasterSelect from '../../components/RemoteMasterSelect.vue';
import SalesCashAccountSelect from '../../components/SalesCashAccountSelect.vue';
import {
  productCategoryOptions,
  validProductCategory,
} from '../../contract-categories';
import { errorText, money } from '../../data';
import { personLabel } from '../../directory';
import { documentLabel } from '../../document-label';
import {
  contractInternalOrderNo,
  DOMESTIC_CURRENCY,
  isSampleBusinessType,
  salesChannelOf,
  sampleBusinessType,
} from '../../sales-channel';
import CustomerEditor from '../../trade/customers/CustomerEditor.vue';
import {
  attachmentPurposeOptions,
  historicalAdditionalAmount,
  salesChargesTotal,
} from '../feedback-model';
import {
  applyReferencePrices,
  contractCompanyOptions,
  contractItemsTotal,
  contractLineAmount,
  copyContractLine,
  currencyOptions,
  hasProductVersion,
  invalidateLinePrices,
  taxOptions,
  unitPriceFromAmount,
} from '../model';
import {
  applyConfiguredContractItem,
  contractConfigurationLockReason,
  contractConfigurationSummary,
  requestedContractLineIds,
} from './contract-product-configuration';
import ContractProductConfigurationModal from './ContractProductConfigurationModal.vue';
import ProductPicker from './ProductPicker.vue';

const props = defineProps<{
  contract?: Contract;
  /** 新建时带入另一份合同的产品、成交价和条件（复制上一单） */
  copyFrom?: Contract;
  defaultBusinessType?: 'DOMESTIC' | 'FOREIGN';
  directory?: Directory;
  master: MasterRecord[];
  open: boolean;
}>();
const emit = defineEmits<{
  attachmentRemoved: [contract?: Contract];
  close: [];
  companyChanged: [contract: Contract];
  saved: [contract: Contract];
}>();
const access = ref<Access>();
const orderCompanies = computed(() =>
  contractCompanyOptions(access.value?.companies ?? [], props.contract),
);
function editableInternalOrderNo(contract?: Contract) {
  return documentLabel({ name: contract?.name }, '', contract?.code);
}
const form = reactive({
  companyId: undefined as number | undefined,
  receiptAccountId: undefined as number | undefined,
  name: '',
  customerId: '',
  businessType: (props.defaultBusinessType ?? 'DOMESTIC') as string,
  productCategory: undefined as string | undefined,
  currency: 'CNY',
  taxBasis: 'TAX_INCLUDED' as TaxBasis,
  ownerUserId: undefined as number | undefined,
  departmentId: undefined as number | undefined,
  signedDate: '',
  alibabaTradeAssuranceNo: '',
  useTradeAssurance: false,
  paymentTerms: '',
  deliveryRequirement: '',
  attachmentIds: [] as string[],
});
const receiptAccountSnapshot = ref<ReceiptAccountSnapshot>();
const companyChange = reactive({
  companyId: undefined as number | undefined,
  error: '',
  key: '',
  open: false,
  reason: '',
  saving: false,
});
const companyChangeOptions = computed(() =>
  orderCompanies.value.filter((option) => option.value !== form.companyId),
);
/** 业务线由入口决定（外贸 / 内销部门），编辑时沿用原合同；历史合同没有业务类型算外贸 */
const channel = computed(() =>
  props.contract
    ? salesChannelOf(props.contract.businessType)
    : salesChannelOf(props.defaultBusinessType ?? 'DOMESTIC'),
);
const domestic = computed(() => channel.value === 'DOMESTIC');
/** 关掉样品时回到的业务类型：原合同的政府等类型保留，否则就是业务线本身 */
const baseBusinessType = computed(() =>
  props.contract?.businessType &&
  !isSampleBusinessType(props.contract.businessType)
    ? props.contract.businessType
    : channel.value,
);
/** 样品单允许零价；外贸、内销各有自己的样品类型 */
const sample = computed({
  get: () => isSampleBusinessType(form.businessType),
  set: (value: boolean) => {
    form.businessType = value
      ? sampleBusinessType(channel.value)
      : baseBusinessType.value;
  },
});
const lines = ref<ContractItem[]>([]);
const expanded = ref<string[]>([]);
const saving = ref(false);
const activationCandidate = ref<Contract>();
const resolving = ref(false);
const panelError = ref('');
const priceNotice = ref('');
const pickerOpen = ref(false);
const customerEditorOpen = ref(false);
const configurationOpen = ref(false);
const configurationBulk = ref(false);
const configurationItems = ref<ContractItem[]>([]);
const selectedConfigurationIds = ref<string[]>([]);
const newCustomerName = ref('');
const childOpen = computed(
  () =>
    pickerOpen.value ||
    !!activationCandidate.value ||
    customerEditorOpen.value ||
    configurationOpen.value ||
    companyChange.open,
);
const deletingAttachmentId = ref<string>();
const editorBusy = computed(
  () =>
    saving.value ||
    resolving.value ||
    childOpen.value ||
    !!deletingAttachmentId.value,
);
const showLineOrder = computed(
  () => !props.contract || props.contract.status === 'DRAFT',
);
const canReorderLines = computed(
  () =>
    showLineOrder.value &&
    lines.value.length > 1 &&
    !saving.value &&
    !resolving.value &&
    !childOpen.value,
);
const draggedLineId = ref<string>();
const dropLineId = ref<string>();
const draggedLineIndex = computed(() =>
  draggedLineId.value === undefined
    ? -1
    : lines.value.findIndex((line) => line.id === draggedLineId.value),
);
const replacementId = ref<string>();
const key = ref('');
const expectedVersion = ref(0);
const batchDate = ref('');
const attachments = ref<ContractAttachment[]>([]);
const attachmentsById = computed(
  () => new Map(attachments.value.map((file) => [file.id, file])),
);
const attachmentsLoading = ref(false);
const attachmentsError = ref('');
const storedAttachmentIds = new Set<string>();
let pendingAttachmentUnlinks = 0;
let savedBusinessVersion: number | undefined;
const savedAttachments = computed(() => {
  const contractId = props.contract?.id;
  return attachments.value.filter(
    ({ targets }) =>
      !targets?.length ||
      targets.some(({ kind, id }) => kind === 'CONTRACT' && id === contractId),
  );
});
const savedAttachmentColumns = [
  { title: '附件名称', dataIndex: 'name', ellipsis: true },
  { title: '资料分类', key: 'category', width: 110 },
  { title: '大小', key: 'size', width: 85 },
  { title: '上传时间', key: 'createdAt', width: 175 },
  { title: '操作', key: 'action', width: 75 },
];
const draftFiles = ref<File[]>([]);
const lineFiles = ref<Record<string, File[]>>({});
const filePurposes = ref(new Map<File, string>());
const chargeNameOptions = [
  { value: '运费' },
  { value: '模具费' },
  { value: '税费' },
];
const charges = ref<SalesCharge[]>([]);
const historicalCharges = computed(() =>
  historicalAdditionalAmount(props.contract),
);
const chargeTotal = computed(() =>
  salesChargesTotal(charges.value).plus(historicalCharges.value),
);
const quantityInputs = new Map<string, { focus: () => void }>();
const priceInputs = new Map<string, { focus: () => void }>();
/** 内销总价输入中的原值；离开输入框后改回按单价计算的总价 */
const amountDrafts = reactive<Record<string, string>>({});
const customerChoices = ref<MasterRecord[]>([]);
const customerLoading = ref(false);
const customerError = ref('');
const customerKeyword = ref('');
const customerPage = ref(1);
const customerTotal = ref(0);
/** 新建合同时，所选客户最近的合同；用于带出订单公司、币种和复制上一单 */
const recentContracts = ref<ContractBoardRow[]>([]);
const copyChoice = ref<string>();
const copying = ref(false);
let recentSequence = 0;
const recentOptions = computed(() =>
  recentContracts.value.map((row) => ({
    value: row.id,
    label: `${contractInternalOrderNo(row, row.salesChannel ?? 'FOREIGN') || '内部单号待补齐'} · ${row.signedDate ?? '日期未填'} · ${row.firstItem ?? '无产品'}${row.itemCount > 1 ? ` 等 ${row.itemCount} 项` : ''}${row.migrated ? '（金智）' : ''}`,
  })),
);
async function loadRecentContracts(customerId: string) {
  const run = ++recentSequence;
  recentContracts.value = [];
  copyChoice.value = undefined;
  if (!customerId || props.contract) return;
  try {
    const result = await getContractBoard({
      tab: 'ALL',
      customerId,
      pageNo: 1,
      pageSize: 5,
      sort: 'SIGNED',
      order: 'DESC',
    });
    if (run !== recentSequence || !props.open || form.customerId !== customerId)
      return;
    recentContracts.value = result.list.filter(
      (row) => row.status !== 'CANCELLED',
    );
    copyChoice.value = recentContracts.value[0]?.id;
    // 订单公司和币种按这个客户上一份新系统合同带出，可以改
    const last = recentContracts.value.find(
      (row) => row.companyId && row.currency,
    );
    if (last && !form.companyId) {
      const known = orderCompanies.value.some(
        (option) => option.value === last.companyId,
      );
      if (known) form.companyId = last.companyId ?? undefined;
    }
    if (last?.currency && lines.value.length === 0 && !domestic.value)
      form.currency = last.currency;
  } catch {
    // 最近合同只是便利信息，读取失败不影响新建
  }
}
/** 复制上一单：带入产品、规格、成交价和条件；交期和附件不带，没有产品档案的历史明细跳过。 */
function applyCopy(source: Contract) {
  if (
    source.companyId &&
    orderCompanies.value.some((o) => o.value === source.companyId)
  )
    form.companyId = form.companyId ?? source.companyId;
  if (/^[A-Z]{3}$/.test(String(source.currency ?? '')) && !domestic.value)
    form.currency = source.currency;
  form.taxBasis =
    source.items[0]?.taxBasis === 'TAX_EXCLUDED'
      ? 'TAX_EXCLUDED'
      : 'TAX_INCLUDED';
  if (validProductCategory(source.productCategory))
    form.productCategory = source.productCategory ?? undefined;
  if (!form.customerId) form.customerId = source.customerId;
  form.paymentTerms = form.paymentTerms || (source.paymentTerms ?? '');
  form.deliveryRequirement =
    form.deliveryRequirement || String(source.deliveryRequirement ?? '');
  const usable = source.items.filter((item) => item.skuId);
  lines.value = usable.map((item) =>
    copyContractLine(
      {
        ...item,
        requiredDate: undefined,
        attachmentIds: [],
        attachmentPurposes: {},
        taxBasis: form.taxBasis,
      },
      newIdempotencyKey(),
    ),
  );
  const skipped = source.items.length - usable.length;
  const sourceNumber = contractInternalOrderNo(
    source,
    salesChannelOf(source.businessType),
  );
  priceNotice.value = `已从 ${sourceNumber || '上一单'} 带入 ${usable.length} 项产品和成交价${skipped ? `，${skipped} 项没有对应产品档案未带入` : ''}。请核对数量、单价${domestic.value ? '并填写交期' : ''}。`;
}
async function copyRecent() {
  const id = copyChoice.value;
  if (!id || copying.value) return;
  copying.value = true;
  try {
    const source = await getContract(id);
    if (!props.open) return;
    applyCopy(source);
  } catch (error) {
    panelError.value = errorText(error);
  } finally {
    copying.value = false;
  }
}
const customerOptions = computed(() =>
  customerChoices.value.map((customer) => ({
    value: customer.id,
    label: `${customer.name}${customer.active ? '' : '（已停用）'}`,
    description: customer.code,
    disabled: !customer.active,
  })),
);
let customerSequence = 0;
let editorSequence = 0;
let productSequence = 0;
let customerTimer: ReturnType<typeof setTimeout> | undefined;

async function loadCustomers(reset = false) {
  if (!props.open) return;
  const run = ++customerSequence;
  if (reset) customerPage.value = 1;
  customerLoading.value = true;
  customerError.value = '';
  try {
    const result = await getCustomers({
      keyword: customerKeyword.value.trim() || undefined,
      salesChannel: channel.value,
      active: true,
      pageNo: customerPage.value,
      pageSize: 30,
    });
    if (run !== customerSequence || !props.open) return;
    const previous = reset
      ? customerChoices.value.filter((row) => row.id === form.customerId)
      : customerChoices.value;
    customerChoices.value = [
      ...new Map(
        [...previous, ...result.list].map((row) => [row.id, row]),
      ).values(),
    ];
    customerTotal.value = result.total;
    if (
      form.customerId &&
      !customerChoices.value.some((row) => row.id === form.customerId)
    ) {
      const selectedId = form.customerId;
      const selected = await getCustomer(selectedId);
      if (
        run === customerSequence &&
        props.open &&
        selectedId === form.customerId
      )
        customerChoices.value.unshift(selected);
    }
  } catch (error) {
    if (run === customerSequence) customerError.value = errorText(error);
  } finally {
    if (run === customerSequence) customerLoading.value = false;
  }
}
function searchCustomers(value: string) {
  clearTimeout(customerTimer);
  ++customerSequence;
  customerKeyword.value = value;
  customerTimer = setTimeout(() => {
    void loadCustomers(true);
  }, 200);
}
function createCustomer() {
  if (saving.value || resolving.value || childOpen.value) return;
  newCustomerName.value = customerKeyword.value.trim();
  customerEditorOpen.value = true;
}
function selectCreatedCustomer(customer: Customer) {
  if (!props.open || !customerEditorOpen.value) return;
  clearTimeout(customerTimer);
  ++customerSequence;
  customerLoading.value = false;
  customerError.value = '';
  customerChoices.value = [
    customer,
    ...customerChoices.value.filter((entry) => entry.id !== customer.id),
  ];
  form.customerId = customer.id;
  customerKeyword.value = '';
  customerEditorOpen.value = false;
}
function moreCustomers(event: Event) {
  const element = event.target as HTMLElement;
  if (
    customerLoading.value ||
    customerPage.value * 30 >= customerTotal.value ||
    element.scrollHeight - element.scrollTop - element.clientHeight > 24
  )
    return;
  customerPage.value++;
  void loadCustomers();
}
onBeforeUnmount(() => {
  ++customerSequence;
  ++editorSequence;
  ++productSequence;
  clearTimeout(customerTimer);
});
function bindQuantityInput(id: string, input: unknown) {
  if (input && typeof (input as { focus?: unknown }).focus === 'function')
    quantityInputs.set(id, input as { focus: () => void });
  else quantityInputs.delete(id);
}
function bindPriceInput(id: string, input: unknown) {
  if (input && typeof (input as { focus?: unknown }).focus === 'function')
    priceInputs.set(id, input as { focus: () => void });
  else priceInputs.delete(id);
}
async function focusQuantity(id?: string) {
  await nextTick();
  if (props.open && id) quantityInputs.get(id)?.focus();
}
function focusNextLine(id: string) {
  const index = lines.value.findIndex((line) => line.id === id);
  if (index !== -1) void focusQuantity(lines.value[index + 1]?.id);
}
const total = computed(() => contractItemsTotal(lines.value));
const totalQuantity = computed(() => {
  const totalsByUnit = new Map<string, BigNumber>();
  for (const line of lines.value) {
    const quantity = new BigNumber(line.quantity ?? Number.NaN);
    if (!quantity.isFinite()) continue;
    const unit = line.unit?.trim() || '（单位未填）';
    totalsByUnit.set(unit, quantity.plus(totalsByUnit.get(unit) ?? 0));
  }
  return (
    [...totalsByUnit]
      .map(([unit, quantity]) => `${quantity.toFormat()} ${unit}`)
      .join(' / ') || '0'
  );
});
const missingPrices = computed(
  () =>
    lines.value.filter((line) => contractLineAmount(line) === undefined).length,
);
const lockedIds = computed(() => requestedContractLineIds(props.contract));
function configurationLock(item: ContractItem) {
  return contractConfigurationLockReason(item, lockedIds.value.has(item.id));
}
const configurableItems = computed(() =>
  lines.value.filter((item) => !configurationLock(item)),
);
const selectedConfigurationItems = computed(() =>
  configurableItems.value.filter((item) =>
    selectedConfigurationIds.value.includes(item.id),
  ),
);
function selectConfiguration(item: ContractItem, selected: boolean) {
  if (configurationLock(item)) return;
  selectedConfigurationIds.value = selected
    ? [...new Set([...selectedConfigurationIds.value, item.id])]
    : selectedConfigurationIds.value.filter((id) => id !== item.id);
}
function openConfiguration(item?: ContractItem) {
  const targets = item ? [item] : selectedConfigurationItems.value;
  if (targets.length === 0 || targets.some((row) => configurationLock(row)))
    return;
  configurationItems.value = targets;
  configurationBulk.value = !item;
  configurationOpen.value = true;
}
function onConfigured(
  results: Array<{ lineId: string; snapshot: ContractItem }>,
) {
  if (
    results.length !== configurationItems.value.length ||
    results.some(
      (result) =>
        !lines.value.some(
          (item) => item.id === result.lineId && !configurationLock(item),
        ),
    )
  ) {
    message.warning('合同明细已变化，请重新选择产品配置');
    return;
  }
  const snapshots = new Map(
    results.map((result) => [result.lineId, result.snapshot]),
  );
  lines.value = lines.value.map((item) =>
    snapshots.has(item.id)
      ? applyConfiguredContractItem(item, snapshots.get(item.id)!)
      : item,
  );
  configurationOpen.value = false;
  priceNotice.value = `已采用 ${results.length} 行对应的成品 SKU；原数量、成交单价、交期和合同图稿已保留，旧参考价来源已清除，请核对成交价或重新匹配参考价。`;
}
/** 外贸建合同不填交期；内销保留，按内销习惯叫销售数量、单价、总价 */
const columns = computed(() =>
  [
    ...(showLineOrder.value
      ? [{ title: '顺序', key: 'lineOrder', width: 100 }]
      : []),
    { title: '选择', key: 'configurationSelection', width: 45 },
    { title: '产品与规格', key: 'product', width: 300 },
    { title: '单位', dataIndex: 'unit', width: 60 },
    {
      title: domestic.value ? '销售数量' : '数量',
      key: 'quantity',
      width: 130,
    },
    {
      title: domestic.value ? '单价' : '成交单价',
      key: 'unitPrice',
      width: 150,
    },
    { title: domestic.value ? '总价' : '金额', key: 'amount', width: 130 },
    { title: '交期', key: 'date', width: 165 },
    { title: '明细备注', key: 'remark', width: 200 },
    { title: '操作', key: 'action', width: 150 },
  ].filter((column) => domestic.value || column.key !== 'date'),
);
function moveLine(from: number, to: number) {
  const line = lines.value[from];
  if (!canReorderLines.value || !line || !lines.value[to] || from === to)
    return;
  const reordered = [...lines.value];
  reordered.splice(from, 1);
  reordered.splice(to, 0, line);
  lines.value = reordered;
}
function startLineDrag(event: DragEvent, id: string) {
  if (!canReorderLines.value || !event.dataTransfer) {
    event.preventDefault();
    return;
  }
  draggedLineId.value = id;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-fdm-contract-line', id);
}
function clearLineDrag() {
  draggedLineId.value = undefined;
  dropLineId.value = undefined;
}
function lineSortRow(record: ContractItem, index?: number) {
  const from = draggedLineIndex.value;
  if (
    !canReorderLines.value ||
    from === -1 ||
    index === undefined ||
    from === index
  )
    return {};
  return {
    class: {
      'line-drop-above': dropLineId.value === record.id && index < from,
      'line-drop-below': dropLineId.value === record.id && index > from,
    },
    onDragover(event: DragEvent) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      dropLineId.value = record.id;
    },
    onDragleave(event: DragEvent) {
      const row = event.currentTarget as HTMLElement;
      if (
        !row.contains(event.relatedTarget as Node | null) &&
        dropLineId.value === record.id
      ) {
        dropLineId.value = undefined;
      }
    },
    onDrop(event: DragEvent) {
      event.preventDefault();
      moveLine(from, index);
      clearLineDrag();
    },
  };
}
function lineAmountValue(line: ContractItem) {
  return amountDrafts[line.id] ?? contractLineAmount(line);
}
/** 内销单价、总价互相联动：填总价按数量反推单价 */
function changeLineAmount(line: ContractItem, value: null | number | string) {
  amountDrafts[line.id] = value === null ? '' : String(value);
  const price = unitPriceFromAmount(line.quantity, value);
  if (price !== undefined) line.unitPrice = price;
}
function lineAmountHint(line: ContractItem) {
  const draft = amountDrafts[line.id];
  if (draft === undefined || draft === '') return '';
  if (unitPriceFromAmount(line.quantity, draft) === undefined)
    return '先填销售数量';
  const actual = contractLineAmount(line);
  return actual !== undefined && !new BigNumber(actual).eq(draft)
    ? `按单价折算为 ${money(actual)}`
    : '';
}
async function loadAttachments() {
  const contractId = props.contract?.id;
  if (!contractId || !props.open || attachmentsLoading.value) return;
  const run = editorSequence;
  attachmentsLoading.value = true;
  attachmentsError.value = '';
  try {
    const result = await getAttachments(contractId);
    if (run === editorSequence && props.open) attachments.value = result.items;
  } catch (error) {
    if (run === editorSequence && props.open)
      attachmentsError.value = errorText(error);
  } finally {
    if (run === editorSequence) attachmentsLoading.value = false;
  }
}
async function syncAttachmentVersion(contractId: string, run: number) {
  const latest = await getContract(contractId);
  if (run !== editorSequence || !props.open) return;
  // Only advance past versions created by unlinking the deleted files.
  if (
    pendingAttachmentUnlinks > 0 &&
    latest.version === expectedVersion.value + pendingAttachmentUnlinks &&
    latest.businessVersion === savedBusinessVersion
  ) {
    expectedVersion.value = latest.version;
    pendingAttachmentUnlinks = 0;
    key.value = newIdempotencyKey();
  }
  return latest;
}
function confirmAttachmentDeletion(fileId: string) {
  const contractId = props.contract?.id;
  const file = attachmentsById.value.get(fileId);
  if (!contractId || !file?.canDelete || editorBusy.value) return;
  const run = editorSequence;
  Modal.confirm({
    title: '删除附件',
    content: `删除后立即生效。确定删除「${file.name}」吗？`,
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      if (run !== editorSequence || !props.open || editorBusy.value) return;
      deletingAttachmentId.value = file.id;
      try {
        await deleteAttachment(contractId, file.id);
        if (run !== editorSequence || !props.open) return;
        attachments.value = attachments.value.filter(
          ({ id }) => id !== file.id,
        );
        form.attachmentIds = form.attachmentIds.filter((id) => id !== file.id);
        for (const line of lines.value) {
          line.attachmentIds = line.attachmentIds?.filter(
            (id) => id !== file.id,
          );
          if (line.attachmentPurposes)
            line.attachmentPurposes = Object.fromEntries(
              Object.entries(line.attachmentPurposes).filter(
                ([id]) => id !== file.id,
              ),
            );
        }
        if (storedAttachmentIds.delete(file.id)) pendingAttachmentUnlinks++;
        message.success('附件已删除');
        let latest: Contract | undefined;
        try {
          latest = await syncAttachmentVersion(contractId, run);
        } catch (error) {
          if (run === editorSequence && props.open)
            message.warning(`合同资料刷新失败：${errorText(error)}`);
        }
        if (run === editorSequence && props.open)
          emit('attachmentRemoved', latest);
      } catch (error) {
        if (run === editorSequence && props.open)
          message.error(errorText(error));
        throw error;
      } finally {
        if (run === editorSequence) deletingAttachmentId.value = undefined;
      }
    },
  });
}
watch(
  () => props.open,
  async (open) => {
    const run = ++editorSequence;
    ++productSequence;
    ++customerSequence;
    clearTimeout(customerTimer);
    pickerOpen.value = false;
    activationCandidate.value = undefined;
    customerEditorOpen.value = false;
    companyChange.open = false;
    clearLineDrag();
    resolving.value = false;
    attachmentsLoading.value = false;
    deletingAttachmentId.value = undefined;
    if (!open) return;
    const contract = props.contract;
    panelError.value = '';
    priceNotice.value = '';
    attachmentsError.value = '';
    attachments.value = [];
    draftFiles.value = [];
    lineFiles.value = {};
    filePurposes.value = new Map();
    charges.value = (contract?.salesCharges ?? []).map((charge) => ({
      ...charge,
    }));
    expanded.value = [];
    configurationOpen.value = false;
    configurationItems.value = [];
    selectedConfigurationIds.value = [];
    batchDate.value = '';
    key.value = newIdempotencyKey();
    expectedVersion.value = contract?.version ?? 0;
    savedBusinessVersion = contract?.businessVersion;
    pendingAttachmentUnlinks = 0;
    storedAttachmentIds.clear();
    receiptAccountSnapshot.value = contract?.receiptAccount ?? undefined;
    Object.assign(form, {
      companyId: contract?.companyId,
      receiptAccountId: contract?.receiptAccount?.id,
      name: editableInternalOrderNo(contract),
      customerId: contract?.customerId ?? '',
      businessType: contract
        ? (contract.businessType ?? 'FOREIGN')
        : channel.value,
      productCategory: contract?.productCategory || undefined,
      currency: domestic.value
        ? DOMESTIC_CURRENCY
        : (contract?.currency ?? 'CNY'),
      taxBasis:
        contract?.items[0]?.taxBasis === 'TAX_EXCLUDED'
          ? 'TAX_EXCLUDED'
          : 'TAX_INCLUDED',
      ownerUserId: contract?.ownerUserId,
      departmentId: contract?.departmentId,
      signedDate:
        contract?.signedDate ?? new Date().toLocaleDateString('sv-SE'),
      alibabaTradeAssuranceNo: contract?.alibabaTradeAssuranceNo ?? '',
      useTradeAssurance:
        contract?.useTradeAssurance ??
        Boolean(
          contract?.alibabaTradeAssuranceNo &&
          contract.alibabaTradeAssuranceNo !== '不报关',
        ),
      paymentTerms: contract?.paymentTerms ?? '',
      deliveryRequirement: contract?.deliveryRequirement ?? '',
      attachmentIds: Array.isArray(contract?.attachmentIds)
        ? [...contract.attachmentIds]
        : [],
    });
    lines.value = (contract?.items ?? []).map((line) => ({
      ...line,
      attachmentIds: [...(line.attachmentIds ?? [])],
      attachmentPurposes: { ...line.attachmentPurposes },
    }));
    for (const id of form.attachmentIds) storedAttachmentIds.add(id);
    for (const line of lines.value) {
      for (const id of line.attachmentIds ?? []) storedAttachmentIds.add(id);
      for (const id of Object.keys(line.attachmentPurposes ?? {}))
        storedAttachmentIds.add(id);
    }
    recentContracts.value = [];
    copyChoice.value = undefined;
    if (!contract && props.copyFrom) {
      form.customerId = props.copyFrom.customerId ?? '';
      applyCopy(props.copyFrom);
    }
    customerChoices.value = props.master.filter(
      (row) => row.type === 'CUSTOMER' && row.id === form.customerId,
    );
    customerKeyword.value = '';
    void loadCustomers(true);
    if (contract) void loadAttachments();
    try {
      const currentAccess = await getAccess();
      if (run !== editorSequence || !props.open) return;
      access.value = currentAccess;
      if (!contract) {
        form.ownerUserId = access.value.userId;
        form.departmentId = access.value.departmentId;
        if (
          form.companyId &&
          !orderCompanies.value.some(
            (option) => option.value === form.companyId,
          )
        )
          form.companyId = undefined;
      }
    } catch (error) {
      if (run !== editorSequence || !props.open) return;
      panelError.value = errorText(error);
    }
  },
);
watch(
  () => form.customerId,
  (customerId) => {
    if (props.open && !props.contract) void loadRecentContracts(customerId);
  },
);
function showPicker(lineId?: string) {
  if (saving.value || resolving.value || childOpen.value) return;
  panelError.value = '';
  replacementId.value = lineId;
  pickerOpen.value = true;
}
function closePicker() {
  if (resolving.value) return;
  ++productSequence;
  pickerOpen.value = false;
}
function changePricing() {
  if (lines.value.length === 0) return;
  lines.value = invalidateLinePrices(lines.value, form.taxBasis);
  priceNotice.value =
    '币种或税费口径已变化，原单价已清空。请重新匹配参考价或填写本次成交价；数量和定制要求已保留。';
}
async function chooseProducts(products: Product[]) {
  if (
    !props.open ||
    !pickerOpen.value ||
    resolving.value ||
    products.length === 0
  )
    return;
  const run = ++productSequence;
  const session = editorSequence;
  const replacement = replacementId.value;
  resolving.value = true;
  panelError.value = '';
  try {
    const selected = replacement ? products.slice(0, 1) : products;
    const resolved = await resolveProducts({
      companyId: 0,
      currency: form.currency,
      taxBasis: form.taxBasis,
      items: selected.map((product) => ({
        productId: product.id,
        productVersion: product.version,
      })),
    });
    if (
      run !== productSequence ||
      session !== editorSequence ||
      !props.open ||
      !pickerOpen.value
    )
      return;
    let focusId: string | undefined;
    const duplicate = resolved.some((line) =>
      lines.value.some((existing) => existing.skuId === line.skuId),
    );
    if (replacement) {
      const id = replacement;
      const original = lines.value.find((line) => line.id === id);
      const first = resolved[0];
      if (original && first) {
        focusId = hasProductVersion(original) ? id : newIdempotencyKey();
        lines.value = lines.value.map((line) =>
          line.id === id
            ? {
                ...first,
                id: focusId!,
                quantity: original.quantity,
                requiredDate: original.requiredDate,
              }
            : line,
        );
      }
    } else {
      const added = resolved.map((line) => ({
        ...line,
        id: newIdempotencyKey(),
        requiredDate: batchDate.value || undefined,
      }));
      lines.value.push(...added);
      focusId = added[0]?.id;
    }
    pickerOpen.value = false;
    if (duplicate)
      message.info(
        `重复 SKU 已保留独立明细，方便分别填写包装、图稿${domestic.value ? '或交期' : ''}`,
      );
    void focusQuantity(focusId);
  } catch (error) {
    if (
      run !== productSequence ||
      session !== editorSequence ||
      !props.open ||
      !pickerOpen.value
    )
      return;
    panelError.value = `${errorText(error)}。请刷新选品列表，核对最新资料后重新选择；当前合同输入已保留。`;
  } finally {
    if (run === productSequence && session === editorSequence)
      resolving.value = false;
  }
}
async function reprice() {
  if (saving.value || resolving.value || childOpen.value || !props.open) return;
  const run = ++productSequence;
  const session = editorSequence;
  const available = lines.value.filter((line) => hasProductVersion(line));
  if (available.length === 0) {
    message.info('历史合同明细需手动确认成交价，或重新选择产品中心规格');
    return;
  }
  resolving.value = true;
  panelError.value = '';
  try {
    const resolved = await resolveProducts({
      companyId: 0,
      currency: form.currency,
      taxBasis: form.taxBasis,
      items: [
        ...new Map(
          available.map((line) => [
            line.skuId,
            { productId: line.skuId, productVersion: line.productVersion! },
          ]),
        ).values(),
      ],
    });
    if (run !== productSequence || session !== editorSequence || !props.open)
      return;
    lines.value = applyReferencePrices(lines.value, resolved);
    priceNotice.value =
      '已按当前币种、税费口径匹配参考价；未匹配的产品仍需定价。';
  } catch (error) {
    if (run !== productSequence || session !== editorSequence || !props.open)
      return;
    panelError.value = errorText(error);
  } finally {
    if (run === productSequence && session === editorSequence)
      resolving.value = false;
  }
}
function requestReprice() {
  Modal.confirm({
    title: '按当前参考价重新定价？',
    content:
      '所有产品中心明细的成交单价将替换为最新匹配参考价。没有参考价的产品会标记为待定价；数量和定制要求保留。',
    okText: '重新匹配',
    onOk: reprice,
  });
}
function copyLine(line: ContractItem) {
  if (!hasProductVersion(line)) {
    message.info('历史规格请先从产品中心重新选择，再复制为独立明细');
    return;
  }
  const copied = copyContractLine(line, newIdempotencyKey());
  lineFiles.value[copied.id] = (lineFiles.value[line.id] ?? []).map((file) => {
    const copy = new File([file], file.name, {
      type: file.type,
      lastModified: file.lastModified,
    });
    filePurposes.value.set(copy, filePurposes.value.get(file) ?? 'ARTWORK');
    return copy;
  });
  lines.value.push(copied);
  void focusQuantity(copied.id);
}
function toggleCustom(id: string) {
  expanded.value = expanded.value.includes(id)
    ? expanded.value.filter((value) => value !== id)
    : [...expanded.value, id];
}
function close() {
  if (editorBusy.value) return;
  const pendingFiles =
    draftFiles.value.length +
    Object.values(lineFiles.value).reduce(
      (sum, files) => sum + files.length,
      0,
    );
  Modal.confirm({
    title: '关闭合同编辑？',
    content:
      pendingFiles > 0
        ? `尚未保存的修改和 ${pendingFiles} 个待上传附件将丢失。`
        : '尚未保存的本次修改将丢失。',
    okText: '关闭',
    onOk: () => emit('close'),
  });
}
function openCompanyChange() {
  if (editorBusy.value) return;
  companyChange.companyId = undefined;
  companyChange.reason = '';
  companyChange.error = '';
  companyChange.key = newIdempotencyKey();
  companyChange.open = true;
}
async function saveCompanyChange() {
  const contract = props.contract;
  const { companyId } = companyChange;
  const reason = companyChange.reason.trim();
  if (!contract || !companyChange.open || companyChange.saving) return;
  if (
    !companyChangeOptions.value.some((option) => option.value === companyId)
  ) {
    companyChange.error = '请选择新的合同主体';
    return;
  }
  if (!reason) {
    companyChange.error = '请填写更正原因';
    return;
  }
  const run = editorSequence;
  companyChange.saving = true;
  companyChange.error = '';
  try {
    const result = await contractAction(
      contract.id,
      'CHANGE_CONTRACT_COMPANY',
      expectedVersion.value,
      companyChange.key,
      { companyId, reason },
    );
    if (run !== editorSequence) return;
    form.companyId = result.companyId;
    form.receiptAccountId = result.receiptAccount?.id;
    receiptAccountSnapshot.value = result.receiptAccount ?? undefined;
    expectedVersion.value = result.version;
    key.value = newIdempotencyKey();
    companyChange.open = false;
    emit('companyChanged', result);
    message.success('合同主体已更正');
  } catch (error) {
    if (run === editorSequence) companyChange.error = errorText(error);
  } finally {
    companyChange.saving = false;
  }
}
async function save(activate = false) {
  if (editorBusy.value) return;
  if (!validProductCategory(form.productCategory)) {
    panelError.value = '请选择合同产品分类';
    return;
  }
  if (
    form.companyId === undefined ||
    form.companyId <= 0 ||
    !form.customerId ||
    !form.ownerUserId ||
    !form.signedDate
  ) {
    panelError.value = '请补齐合同主体、客户、负责人和签订日期';
    return;
  }
  const enteredName = form.name.trim();
  const original = props.contract;
  // 保存其他字段时保留历史值，填写新内部单号后再替换。
  const name =
    original && enteredName === editableInternalOrderNo(original)
      ? original.name?.trim()
      : enteredName;
  if (!name) {
    panelError.value = '请填写内部单号';
    return;
  }
  if (lines.value.length === 0) {
    panelError.value = '请至少从产品中心选择一个具体规格';
    return;
  }
  const invalid = lines.value.findIndex(
    (line) =>
      !Number.isFinite(Number(line.quantity)) ||
      Number(line.quantity) <= 0 ||
      (line.unitPrice !== null &&
        line.unitPrice !== undefined &&
        (!Number.isFinite(Number(line.unitPrice)) ||
          Number(line.unitPrice) < 0)),
  );
  if (invalid !== -1) {
    panelError.value = `第 ${invalid + 1} 行数量应大于零，成交单价应为非负金额或留空待定价`;
    return;
  }
  if (
    charges.value.some(
      (charge) =>
        !charge.name.trim() ||
        !Number.isFinite(Number(charge.amount)) ||
        Number(charge.amount) < 0,
    )
  ) {
    panelError.value = '请填写收费名称及非负金额';
    return;
  }
  if (activate && missingPrices.value) {
    panelError.value = '请先补齐成交单价再生效，或保存草稿';
    return;
  }
  if (
    activate &&
    form.useTradeAssurance &&
    !form.alibabaTradeAssuranceNo.trim()
  ) {
    panelError.value = '阿里信保订单请填写实际信保单号后生效';
    return;
  }
  const files = [...draftFiles.value];
  const itemFileBindings: {
    fileIndex: number;
    itemId: string;
    purpose: string;
  }[] = [];
  for (const line of lines.value)
    for (const file of lineFiles.value[line.id] ?? []) {
      itemFileBindings.push({
        itemId: line.id,
        fileIndex: files.length,
        purpose: filePurposes.value.get(file) ?? 'ARTWORK',
      });
      files.push(file);
    }
  const fileError = submissionFilesError(files);
  if (fileError) {
    panelError.value = fileError;
    return;
  }
  saving.value = true;
  panelError.value = '';
  try {
    if (original && pendingAttachmentUnlinks > 0) {
      const run = editorSequence;
      await syncAttachmentVersion(original.id, run);
      if (run !== editorSequence || !props.open) return;
      if (pendingAttachmentUnlinks > 0) {
        panelError.value = '合同已变更，请刷新后重新编辑。当前输入已保留。';
        return;
      }
    }
    const { taxBasis, ...header } = form;
    const payload = {
      ...header,
      name,
      salesCharges: charges.value,
      ...(itemFileBindings.length > 0 ? { itemFileBindings } : {}),
      companyId: form.companyId,
      receiptAccountId: form.receiptAccountId ?? null,
      customerName:
        customerChoices.value.find((record) => record.id === form.customerId)
          ?.name ??
        props.master.find((record) => record.id === form.customerId)?.name ??
        props.contract?.customerName,
      items: lines.value.map((line) => ({
        ...line,
        attachmentPurposes: Object.fromEntries(
          Object.entries(line.attachmentPurposes ?? {}).filter(([id]) =>
            line.attachmentIds?.includes(id),
          ),
        ),
        taxBasis: line.taxBasis || taxBasis,
        unitPrice: line.unitPrice === '' ? null : line.unitPrice,
        requiredDate: line.requiredDate || null,
      })),
    };
    const result = props.contract
      ? await contractActionWithAttachments(
          props.contract.id,
          'UPDATE_CONTRACT',
          expectedVersion.value,
          key.value,
          payload,
          files,
        )
      : await createContractWithAttachments(
          { ...payload, idempotencyKey: key.value },
          files,
        );
    draftFiles.value = [];
    lineFiles.value = {};
    if (activate && (!props.contract || props.contract.status === 'DRAFT')) {
      activationCandidate.value = result;
      return;
    }
    if (!activate)
      message.success(
        missingPrices.value
          ? '合同草稿已保存，生效前请补齐成交价'
          : '合同已保存',
      );
    emit('saved', result);
    emit('close');
  } catch (error) {
    panelError.value = `${errorText(error)}。当前输入已保留，请核对提示中的产品或单据版本后再保存。`;
  } finally {
    saving.value = false;
  }
}
function finishActivation(result: Contract) {
  activationCandidate.value = undefined;
  emit('saved', result);
  emit('close');
}
function cancelActivation() {
  if (activationCandidate.value && !saving.value)
    finishActivation(activationCandidate.value);
}
async function confirmActivation(customization?: ApprovalCustomization) {
  const draft = activationCandidate.value;
  if (!draft || saving.value) return;
  saving.value = true;
  try {
    const result = await contractAction(
      draft.id,
      'CONFIRM_CONTRACT',
      draft.version,
      newIdempotencyKey(),
      customization ? { approvalCustomization: customization } : {},
    );
    message.success(
      result.approvalStage === 'DINGTALK'
        ? '合同已提交审批'
        : '合同已保存并生效，可以继续办理后续业务',
    );
    finishActivation(result);
  } catch (error) {
    message.warning(
      `合同草稿已保存，尚未生效：${errorText(error)}。请从详情继续办理合同生效。`,
    );
    finishActivation(draft);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <FdmResizableDrawer
    resize-key="contract-editor"
    :open="open"
    :title="
      contract
        ? `编辑合同 · ${contractInternalOrderNo(contract, channel) || '内部单号待补齐'}`
        : '新建合同 / 样品'
    "
    width="min(1480px, 98vw)"
    :mask-closable="!editorBusy"
    :keyboard="false"
    :closable="!editorBusy"
    @close="close"
  >
    <div class="editor-stack" :inert="editorBusy">
      <Alert v-if="panelError" type="error" show-icon :message="panelError" />
      <Alert
        v-if="contract && contract.status !== 'DRAFT'"
        type="warning"
        show-icon
        message="正在修订已确认合同；已有采购申请的明细规格受保护，关键条件变化会按业务规则重新校验生效和执行范围。"
      />
      <Card title="合同基本信息" size="small">
        <Form layout="vertical" class="header-fields">
          <Form.Item label="客户" required>
            <Select
              v-model:value="form.customerId"
              :options="customerOptions"
              :loading="customerLoading"
              :filter-option="false"
              show-search
              placeholder="搜索客户名称或编号"
              @search="searchCustomers"
              @popup-scroll="moreCustomers"
            >
              <template #option="option">
                <span>{{ option.label }}</span><small class="muted"> {{ option.description }}</small>
              </template>
            </Select>
            <Button type="link" size="small" @click="createCustomer">
              新增客户并选用
            </Button>
            <Alert v-if="customerError" type="error" :message="customerError" />
          </Form.Item>
          <Form.Item
            v-if="!contract && recentContracts.length"
            label="这个客户最近的合同"
            class="recent-contracts"
            :extra="`合同主体和币种已按最近一份新系统合同带出，可以改。复制会带入产品、规格和成交价，${domestic ? '交期和' : ''}附件不带。`"
          >
            <div class="recent-row">
              <Select
                v-model:value="copyChoice"
                :options="recentOptions"
                style="flex: 1; min-width: 0"
              />
              <Button :loading="copying" @click="copyRecent">复制这一单</Button>
            </div>
          </Form.Item>
          <Form.Item label="合同主体" required>
            <div class="company-field">
              <Select
                v-model:value="form.companyId"
                :options="orderCompanies"
                :disabled="Boolean(contract)"
                placeholder="请选择签约的合同主体（公司）"
                show-search
                option-filter-prop="label"
                @change="form.receiptAccountId = undefined"
              />
              <Button
                v-if="
                  contract?.allowedActions?.includes('CHANGE_CONTRACT_COMPANY')
                "
                :disabled="companyChangeOptions.length === 0"
                @click="openCompanyChange"
              >
                更正主体
              </Button>
            </div>
          </Form.Item>
          <Form.Item
            label="默认收款账户"
            extra="登记回款时默认带入，财务确认时可选择实际到账账户。"
          >
            <SalesCashAccountSelect
              v-model:value="form.receiptAccountId"
              :company-id="form.companyId"
              :snapshot="receiptAccountSnapshot"
            />
          </Form.Item>
          <Form.Item label="内部单号" required>
            <Input
              v-model:value="form.name"
              :maxlength="1000"
              placeholder="填写内部订单号"
            />
          </Form.Item>
          <Form.Item v-if="!domestic" label="阿里信保订单">
            <Switch v-model:checked="form.useTradeAssurance" />
          </Form.Item>
          <Form.Item
            v-if="
              !domestic &&
              (form.useTradeAssurance || form.alibabaTradeAssuranceNo)
            "
            label="阿里信保单号"
            :required="form.useTradeAssurance"
            extra="信保订单生效前填写实际单号。报关安排在报关业务中登记。"
          >
            <Input
              v-model:value="form.alibabaTradeAssuranceNo"
              :maxlength="100"
              allow-clear
              placeholder="请输入实际阿里信保单号"
            />
          </Form.Item>
          <Form.Item label="样品单" extra="免费样品可以把成交单价填为 0。">
            <Switch v-model:checked="sample" />
          </Form.Item>
          <Form.Item
            label="产品分类"
            required
            :extra="
              contract && !contract.productCategory
                ? '原合同未注明分类，请按实际业务选择后保存。'
                : undefined
            "
          >
            <Select
              v-model:value="form.productCategory"
              :options="productCategoryOptions"
              placeholder="请选择产品分类"
            />
          </Form.Item>
          <Form.Item label="负责人" required>
            <Select
              v-model:value="form.ownerUserId"
              :options="
                directory?.users.map((user) => ({
                  value: user.id,
                  label: personLabel(directory, user.id),
                }))
              "
              show-search
              option-filter-prop="label"
            />
          </Form.Item>
          <Form.Item
            v-if="domestic"
            label="合同币种"
            extra="内销合同统一使用人民币。"
          >
            <Input value="人民币（CNY）" readonly />
          </Form.Item>
          <Form.Item v-else label="合同币种" required>
            <Select
              v-model:value="form.currency"
              :options="currencyOptions"
              @change="changePricing"
            />
          </Form.Item>
          <Form.Item v-if="contract" label="默认税费口径" required>
            <Select
              v-model:value="form.taxBasis"
              :options="taxOptions"
              @change="changePricing"
            />
          </Form.Item>
          <Form.Item label="签订日期" required>
            <Input v-model:value="form.signedDate" type="date" />
</Form.Item><Form.Item v-if="contract" label="付款条件">
            <Input.TextArea
              v-model:value="form.paymentTerms"
              :rows="2"
            />
</Form.Item><Form.Item label="交付要求">
            <Input.TextArea
              v-model:value="form.deliveryRequirement"
              :rows="2"
              placeholder="选填，如收定金后30天交货"
            />
          </Form.Item>
        </Form>
      </Card>
      <Card title="产品明细" size="small">
        <div class="editor-stack">
          <span class="muted">可一次选入多个规格；填写数量后按 Enter 填单价，再按 Enter
            进入下一行。</span>
          <Space wrap>
            <Button type="primary" :loading="resolving" @click="showPicker()">
              从产品中心选择
            </Button>
            <Checkbox
              :checked="
                configurableItems.length > 0 &&
                selectedConfigurationItems.length === configurableItems.length
              "
              :indeterminate="
                selectedConfigurationItems.length > 0 &&
                selectedConfigurationItems.length < configurableItems.length
              "
              :disabled="!configurableItems.length || childOpen"
              @update:checked="
                (checked) =>
                  (selectedConfigurationIds = checked
                    ? configurableItems.map((item) => item.id)
                    : [])
              "
            >
              全选可配置明细
            </Checkbox>
            <Button
              :disabled="!selectedConfigurationItems.length || childOpen"
              @click="openConfiguration()"
            >
              批量配置（{{ selectedConfigurationItems.length }} 行）
            </Button>
            <template v-if="domestic">
              <Input
                v-model:value="batchDate"
                type="date"
                style="width: 170px"
              /><Button
                :disabled="!batchDate || !lines.length"
                @click="
                  lines.forEach((line) => (line.requiredDate = batchDate))
                "
              >
                统一设置交期
              </Button>
</template><Button
              :disabled="!lines.length"
              :loading="resolving"
              @click="requestReprice"
            >
              重新匹配参考价
</Button><Tag color="blue">
              {{ form.currency }} ·
              {{ form.taxBasis === 'TAX_INCLUDED' ? '含税' : '未税' }}
            </Tag>
          </Space>
          <Alert
            v-if="priceNotice"
            type="warning"
            show-icon
            :message="priceNotice"
          />
          <Table
            :columns="columns"
            :custom-row="lineSortRow"
            :data-source="lines"
            row-key="id"
            :pagination="false"
            :scroll="{ x: 1450 }"
            :expanded-row-keys="expanded"
            :show-expand-column="false"
          >
            <template #emptyText>
              <Empty
                description="从产品中心批量选择，自动带入规格、单位、标准包装和参考价"
              />
            </template>
            <template #bodyCell="{ column, index, record }">
              <div
                v-if="column.key === 'lineOrder'"
                class="line-order-controls"
              >
                <span
                  class="line-drag-handle"
                  :draggable="canReorderLines"
                  aria-hidden="true"
                  title="拖动调整产品顺序"
                  @dragstart="startLineDrag($event, record.id)"
                  @dragend="clearLineDrag"
                >
                  <GripVertical :size="16" />
                </span>
                <Button
                  type="text"
                  size="small"
                  :disabled="!canReorderLines || index === 0"
                  :aria-label="`上移 ${record.skuName}`"
                  title="上移"
                  @click="moveLine(index, index - 1)"
                >
                  <template #icon><ArrowUp :size="14" /></template>
                </Button>
                <Button
                  type="text"
                  size="small"
                  :disabled="!canReorderLines || index === lines.length - 1"
                  :aria-label="`下移 ${record.skuName}`"
                  title="下移"
                  @click="moveLine(index, index + 1)"
                >
                  <template #icon><ArrowDown :size="14" /></template>
                </Button>
              </div>
              <Checkbox
                v-else-if="column.key === 'configurationSelection'"
                :checked="selectedConfigurationIds.includes(record.id)"
                :disabled="
                  !!configurationLock(record as ContractItem) || childOpen
                "
                :aria-label="`选择配置 ${record.skuName}`"
                @update:checked="
                  (checked) =>
                    selectConfiguration(record as ContractItem, checked)
                "
              />
              <template v-else-if="column.key === 'product'">
                <strong>{{ record.skuName }}</strong>
                <div class="muted">{{ record.skuCode || record.skuId }}</div>
                <div>
                  {{
                    [
                      record.specification,
                      record.material,
                      record.size,
                      record.color,
                      record.shape,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  }}
                </div>
                <div class="muted mt-1">
                  {{ contractConfigurationSummary(record as ContractItem) }}
                </div>
                <div
                  v-if="configurationLock(record as ContractItem)"
                  class="muted"
                >
                  {{ configurationLock(record as ContractItem) }}
                </div>
                <Tag v-if="lockedIds.has(record.id)">
                  已有采购申请，规格已锁定
</Tag><Tag v-else-if="!hasProductVersion(record as ContractItem)">
                  历史合同规格
                </Tag>
              </template>
              <InputNumber
                v-else-if="column.key === 'quantity'"
                :ref="(input) => bindQuantityInput(record.id, input)"
                v-model:value="record.quantity"
                :min="0.000001"
                string-mode
                style="width: 110px"
                @press-enter="priceInputs.get(record.id)?.focus()"
              />
              <template v-else-if="column.key === 'unitPrice'">
                <InputNumber
                  :ref="(input) => bindPriceInput(record.id, input)"
                  v-model:value="record.unitPrice"
                  :min="0"
                  string-mode
                  placeholder="待定价"
                  style="width: 125px"
                  @press-enter="focusNextLine(record.id)"
                />
                <div class="muted">
                  {{
                    record.priceSourceId
                      ? '已带入销售参考价，可调整'
                      : record.unitPrice == null
                        ? '待定价 · 可先存草稿'
                        : '本合同成交价'
                  }}
                </div>
              </template>
              <template v-else-if="column.key === 'amount' && domestic">
                <InputNumber
                  :value="lineAmountValue(record as ContractItem)"
                  :min="0"
                  :precision="2"
                  string-mode
                  placeholder="待定价"
                  style="width: 120px"
                  @update:value="
                    (value) => changeLineAmount(record as ContractItem, value)
                  "
                  @blur="delete amountDrafts[record.id]"
                />
                <div
                  v-if="lineAmountHint(record as ContractItem)"
                  class="muted"
                >
                  {{ lineAmountHint(record as ContractItem) }}
                </div>
              </template>
              <span v-else-if="column.key === 'amount'">{{
                contractLineAmount(record as ContractItem) === undefined
                  ? '待定价'
                  : money(contractLineAmount(record as ContractItem))
              }}</span>
              <Input
                v-else-if="column.key === 'date'"
                v-model:value="record.requiredDate"
                type="date"
              />
              <Input.TextArea
                v-else-if="column.key === 'remark'"
                v-model:value="record.remark"
                :maxlength="1000"
                :auto-size="{ minRows: 1, maxRows: 4 }"
                placeholder="本行补充说明"
              />
              <Space v-else-if="column.key === 'action'" :size="0" wrap>
                <Button
                  type="link"
                  size="small"
                  :disabled="
                    !!configurationLock(record as ContractItem) || childOpen
                  "
                  @click="openConfiguration(record as ContractItem)"
                >
                  本单配置
                </Button>
                <Button
                  type="link"
                  size="small"
                  @click="toggleCustom(record.id)"
                >
                  定制要求
</Button><Button
                  type="link"
                  size="small"
                  @click="copyLine(record as ContractItem)"
                >
                  复制行
</Button><Button
                  type="link"
                  size="small"
                  :disabled="lockedIds.has(record.id)"
                  @click="showPicker(record.id)"
                >
                  更换规格
</Button><Button
                  type="link"
                  size="small"
                  danger
                  :disabled="lockedIds.has(record.id)"
                  @click="lines = lines.filter((line) => line.id !== record.id)"
                >
                  移除
                </Button>
              </Space>
            </template>
            <template #expandedRowRender="{ record }">
              <div class="custom-fields">
                <Form layout="vertical">
                  <Form.Item label="本合同印刷 / LOGO 要求">
                    <Input.TextArea
                      v-model:value="record.printing"
                      :disabled="lockedIds.has(record.id)"
                      :rows="2"
                    />
</Form.Item><Form.Item label="本合同包装 / 唛头 / 箱唛要求">
                    <Input.TextArea
                      v-model:value="record.packaging"
                      :disabled="lockedIds.has(record.id)"
                      :rows="2"
                    />
</Form.Item><Form.Item label="本合同规格图稿">
                    <Select
                      v-if="contract"
                      v-model:value="record.attachmentIds"
                      mode="multiple"
                      :disabled="lockedIds.has(record.id)"
                      :options="
                        attachments
                          .filter(
                            (attachment) =>
                              attachment.category === 'SPECIFICATION',
                          )
                          .map((attachment) => ({
                            value: attachment.id,
                            label: attachment.name,
                          }))
                      "
                      placeholder="从已上传的规格图稿中选择"
                    />
                    <Space
                      v-for="fileId in record.attachmentIds ?? []"
                      :key="fileId"
                      style="margin-top: 8px"
                    >
                      <FilePreviewButton
                        v-if="contract && attachmentsById.has(fileId)"
                        show-name
                        :name="attachmentsById.get(fileId)!.name"
                        :load="() => downloadAttachment(contract!.id, fileId)"
                      />
                      <span v-else>已关联历史图稿</span>
                      <Select
                        :value="record.attachmentPurposes?.[fileId]"
                        :options="attachmentPurposeOptions"
                        :disabled="lockedIds.has(record.id)"
                        placeholder="附件用途"
                        style="width: 160px"
                        @change="
                          (purpose) =>
                            (record.attachmentPurposes = {
                              ...record.attachmentPurposes,
                              [fileId]: String(purpose),
                            })
                        "
                      />
                    </Space>
                    <CreationAttachments
                      :files="lineFiles[record.id] ?? []"
                      :disabled="saving || lockedIds.has(record.id)"
                      title="上传本产品定制资料"
                      @update:files="(files) => (lineFiles[record.id] = files)"
                    />
                    <Space
                      v-for="(file, index) in lineFiles[record.id] ?? []"
                      :key="index"
                      style="margin-top: 8px"
                    >
                      <FilePreviewButton
                        show-name
                        :name="file.name"
                        :file="file"
                      />
                      <Select
                        :value="filePurposes.get(file) ?? 'ARTWORK'"
                        :options="attachmentPurposeOptions"
                        style="width: 160px"
                        @change="
                          (purpose) => filePurposes.set(file, String(purpose))
                        "
                      />
                    </Space>
                  </Form.Item>
                  <template v-if="sample">
                    <Form.Item label="建议采购工厂（可选）">
                      <RemoteMasterSelect
                        v-model:value="record.suggestedSupplierId"
                        type="SUPPLIER"
                        :disabled="lockedIds.has(record.id)"
                        placeholder="选择建议供应商，最终由采购确定"
                      />
                    </Form.Item>
                    <Form.Item label="建议说明">
                      <Input.TextArea
                        v-model:value="record.suggestedSupplierRemark"
                        :disabled="lockedIds.has(record.id)"
                        :rows="2"
                        :maxlength="2000"
                      />
                    </Form.Item>
                  </template>
</Form><Alert
                  type="info"
                  show-icon
                  message="本次印刷、包装、图稿独立保存在合同中，不修改产品档案；系统自动生成实际规格标识。"
                />
              </div>
            </template>
          </Table>
          <Alert
            v-if="missingPrices"
            type="warning"
            show-icon
            :message="`${missingPrices} 条产品明细待定价，可先保存草稿；确认合同前需补齐。明确的免费样品可填写 0。`"
          />
          <div class="total-line">
            <span>共 {{ lines.length }} 条产品明细</span>
            <strong>产品数量合计 {{ totalQuantity }}</strong>
            <strong>已定价小计 {{ money(total, form.currency) }}</strong>
          </div>
        </div>
      </Card>
      <Card title="附加收费" size="small">
        <p class="muted">
          向客户收取的运费、模具费等计入合同应收。公司承担的成本在成本业务中登记。
        </p>
        <Space
          v-for="(charge, index) in charges"
          :key="index"
          style="display: flex; margin-bottom: 8px"
        >
          <AutoComplete
            v-model:value="charge.name"
            :options="chargeNameOptions"
            :default-active-first-option="false"
            class="w-48"
            placeholder="选择或输入费用名称"
            show-arrow
          >
            <input aria-label="费用名称" maxlength="100" />
          </AutoComplete>
          <InputNumber
            v-model:value="charge.amount"
            string-mode
            :min="0"
            :precision="2"
            placeholder="金额"
          />
          <Button danger @click="charges.splice(index, 1)">移除</Button>
        </Space>
        <Button
          :disabled="charges.length >= 50"
          @click="charges.push({ name: '', amount: '0' })"
        >
          增加收费
        </Button>
        <p v-if="Number(historicalCharges) !== 0">
          保留的历史附加金额：{{ money(historicalCharges, form.currency) }}
        </p>
        <p>
          附加收费 {{ money(chargeTotal.toFixed(2), form.currency) }}，合同合计
          {{ money(chargeTotal.plus(total).toFixed(2), form.currency) }}
        </p>
      </Card>
      <CreationAttachments v-model:files="draftFiles" :disabled="editorBusy">
        <template v-if="contract" #saved>
          <section class="mt-3" aria-label="已上传附件">
            <h3 class="mb-2 text-sm font-medium">
              已上传附件<span v-if="savedAttachments.length">
                （{{ savedAttachments.length }}）
              </span>
            </h3>
            <p v-if="attachmentsLoading" class="muted" role="status">
              正在加载附件…
            </p>
            <Alert
              v-else-if="attachmentsError"
              type="warning"
              show-icon
              :message="`附件加载失败：${attachmentsError}`"
            >
              <template #action>
                <Button size="small" @click="loadAttachments">重试</Button>
              </template>
            </Alert>
            <Table
              v-else-if="savedAttachments.length"
              :data-source="savedAttachments"
              :columns="savedAttachmentColumns"
              :pagination="{
                pageSize: 10,
                hideOnSinglePage: true,
                size: 'small',
              }"
              :scroll="{ x: 615 }"
              row-key="id"
              size="small"
            >
              <template #bodyCell="{ column, record }">
                <FilePreviewButton
                  v-if="column.dataIndex === 'name' && contract"
                  show-name
                  :name="record.name"
                  :load="() => downloadAttachment(contract!.id, record.id)"
                />
                <template v-else-if="column.key === 'category'">
                  {{
                    contractAttachmentCategories[record.category] ??
                    record.category
                  }}
                </template>
                <template v-else-if="column.key === 'size'">
                  {{ attachmentSize(Number(record.size)) }}
                </template>
                <template v-else-if="column.key === 'createdAt'">
                  {{ attachmentTime(record.createdAt) }}
                </template>
                <Button
                  v-else-if="column.key === 'action' && record.canDelete"
                  type="link"
                  size="small"
                  danger
                  :aria-label="`删除附件 ${record.name}`"
                  :disabled="editorBusy"
                  :loading="deletingAttachmentId === record.id"
                  @click="confirmAttachmentDeletion(record.id)"
                >
                  删除
                </Button>
              </template>
            </Table>
            <p v-else class="muted">暂无已上传附件</p>
          </section>
        </template>
      </CreationAttachments>
    </div>
    <template #footer>
      <Space>
        <Button :disabled="editorBusy" @click="close"> 取消 </Button><Button :loading="saving" :disabled="editorBusy" @click="save(false)">
          {{
            contract && contract.status !== 'DRAFT'
              ? '保存合同修订'
              : '保存草稿'
          }}
</Button><Button
          v-if="!contract || contract.status === 'DRAFT'"
          type="primary"
          :loading="saving"
          :disabled="editorBusy"
          @click="save(true)"
        >
          保存并生效
        </Button>
      </Space>
    </template>
  </FdmResizableDrawer>
  <Modal
    :open="open && companyChange.open"
    title="更正合同主体"
    ok-text="确认更正"
    :confirm-loading="companyChange.saving"
    :mask-closable="false"
    :keyboard="!companyChange.saving"
    :closable="!companyChange.saving"
    :cancel-button-props="{ disabled: companyChange.saving }"
    :z-index="2100"
    @cancel="!companyChange.saving && (companyChange.open = false)"
    @ok="saveCompanyChange"
  >
    <p>此操作更正销售合同主体。已关联的采购单继续归属原采购公司。</p>
    <Alert
      v-if="companyChange.error"
      type="error"
      show-icon
      :message="companyChange.error"
    />
    <Form layout="vertical">
      <Form.Item label="新的合同主体" required>
        <Select
          v-model:value="companyChange.companyId"
          :options="companyChangeOptions"
          :disabled="companyChange.saving"
          :get-popup-container="(trigger) => trigger.parentElement ?? trigger"
          placeholder="请选择正确的合同主体"
          show-search
          option-filter-prop="label"
        />
      </Form.Item>
      <Form.Item label="更正原因" required>
        <Input.TextArea
          v-model:value="companyChange.reason"
          :disabled="companyChange.saving"
          :maxlength="1000"
          :rows="3"
          placeholder="请说明原主体录错的原因"
        />
      </Form.Item>
    </Form>
  </Modal>
  <ContractActivationApproval
    v-if="open && activationCandidate"
    :busy="saving"
    :contract="activationCandidate"
    @cancel="cancelActivation"
    @confirm="confirmActivation"
  />
  <ContractProductConfigurationModal
    v-if="configurationOpen"
    :open="configurationOpen"
    :items="configurationItems"
    :company-id="0"
    :currency="form.currency"
    :tax-basis="form.taxBasis"
    :bulk="configurationBulk"
    @close="configurationOpen = false"
    @resolved="onConfigured"
  />
  <ProductPicker
    :single="Boolean(replacementId)"
    :busy="resolving"
    :selection-error="panelError"
    :company-id="0"
    :open="pickerOpen"
    :currency="form.currency"
    :tax-basis="form.taxBasis"
    @close="closePicker"
    @selected="chooseProducts"
  />
  <CustomerEditor
    :open="open && customerEditorOpen"
    :initial-name="newCustomerName"
    :sales-channel="channel"
    select-after-save
    @close="customerEditorOpen = false"
    @saved="selectCreatedCustomer"
  />
</template>

<style scoped>
.company-field {
  display: flex;
  gap: 8px;
}

.company-field :deep(.ant-select) {
  flex: 1;
  min-width: 0;
}

.recent-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.header-fields :deep(.recent-contracts) {
  grid-column: span 2;
}

.editor-stack {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.header-fields {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0 18px;
}

.muted {
  font-size: 12px;
  color: #64748b;
}

.line-order-controls {
  display: flex;
  align-items: center;
}

.line-drag-handle {
  display: flex;
  align-items: center;
  color: hsl(var(--muted-foreground));
}

.line-drag-handle[draggable='true'] {
  cursor: grab;
}

:deep(.line-drop-above > td) {
  box-shadow: inset 0 2px var(--ant-color-primary, #1677ff);
}

:deep(.line-drop-below > td) {
  box-shadow: inset 0 -2px var(--ant-color-primary, #1677ff);
}

.custom-fields {
  padding: 12px 20px;
  background: var(--ant-color-fill-quaternary, #f8fafc);
}

.custom-fields form {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.total-line {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  align-items: center;
  justify-content: space-between;
}

.total-line strong {
  font-size: 20px;
}

@media (max-width: 800px) {
  .header-fields,
  .custom-fields form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 500px) {
  .header-fields,
  .custom-fields form {
    grid-template-columns: 1fr;
  }
}
</style>
