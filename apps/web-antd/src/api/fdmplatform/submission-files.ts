export const MAX_SUBMISSION_FILES = 10;
/** 与内销定制订单一致：服务端流式转存对象存储，单个附件和单次提交都不超过 1GB */
export const MAX_ATTACHMENT_BYTES = 1024 * 1024 * 1024;
export const MAX_SUBMISSION_BYTES = 1024 * 1024 * 1024;
export const ATTACHMENT_LIMIT_TEXT = '1 GB';
export const ATTACHMENT_FORMAT_TEXT =
  '支持 AI、PLT、PSD/PSB、CDR、EPS、CAD、SVG 等设计文件，ZIP、RAR、7Z 压缩包，以及 PDF、图片、Office、开放文档和文本';
export const ATTACHMENT_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,.doc,.docx,.docm,.dot,.dotx,.dotm,.xls,.xlsx,.xlsm,.xlt,.xltx,.xltm,.ppt,.pptx,.pptm,.pot,.potx,.potm,.pps,.ppsx,.ppsm,.odt,.ods,.odp,.rtf,.csv,.tsv,.txt,.ai,.plt,.eps,.cdr,.psd,.psb,.dwg,.dxf,.svg,.tif,.tiff,.zip,.rar,.7z';
export const REIMBURSEMENT_ATTACHMENT_ACCEPT = `${ATTACHMENT_ACCEPT},.xml`;

type FileInfo = Pick<File, 'name' | 'size'>;
const extensions = new Set(
  ATTACHMENT_ACCEPT.split(',').map((value) => value.slice(1)),
);

export function submissionFilesError(
  files: readonly FileInfo[],
  allowInvoiceXml = false,
): string {
  if (files.length > MAX_SUBMISSION_FILES) return '每次最多添加 10 个附件';
  let total = 0;
  for (const file of files) {
    if (
      !file.name.trim() ||
      file.name.length > 180 ||
      file.name.includes('/') ||
      file.name.includes('\\') ||
      [...file.name].some((character) => (character.codePointAt(0) ?? 32) < 32)
    )
      return `附件文件名不合法：${file.name}`;
    const extension = file.name.split('.').at(-1)?.toLowerCase() ?? '';
    if (!extensions.has(extension) && !(allowInvoiceXml && extension === 'xml'))
      return `不支持 ${file.name} 的文件格式，${ATTACHMENT_FORMAT_TEXT}`;
    if (
      !Number.isFinite(file.size) ||
      file.size <= 0 ||
      file.size > MAX_ATTACHMENT_BYTES
    )
      return `${file.name} 大小须大于 0 且不超过 ${ATTACHMENT_LIMIT_TEXT}`;
    total += file.size;
  }
  return total > MAX_SUBMISSION_BYTES
    ? `本次附件总大小不能超过 ${ATTACHMENT_LIMIT_TEXT}，请减少文件或分次上传`
    : '';
}

export function attachmentSize(size: number): string {
  return size >= 1024 * 1024
    ? `${(size / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(0.1, size / 1024).toFixed(1)} KB`;
}

export function submissionFormData(
  request: unknown,
  files: readonly File[],
  categories?: readonly string[],
  allowInvoiceXml = false,
): FormData {
  const error = submissionFilesError(files, allowInvoiceXml);
  if (error) throw new Error(error);
  if (categories && categories.length !== files.length)
    throw new Error('附件分类数量与文件数量不一致');
  const form = new FormData();
  form.append(
    'request',
    new Blob([JSON.stringify(request)], { type: 'application/json' }),
  );
  for (const file of files) form.append('files', file, file.name);
  if (categories)
    form.append(
      'fileCategories',
      new Blob([JSON.stringify(categories)], { type: 'application/json' }),
    );
  return form;
}
