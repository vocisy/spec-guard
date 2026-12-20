import type {
  IssueSeverity,
  IssueStatus,
  IssueType,
  RequirementCategory,
  RequirementPriority,
  RequirementStatus,
} from './types'

export const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  functional: 'Функциональное',
  non_functional: 'Нефункциональное',
  constraint: 'Ограничение',
  business: 'Бизнес-правило',
}

export const PRIORITY_LABELS: Record<RequirementPriority, string> = {
  high: 'Высокий',
  medium: 'Средний',
  low: 'Низкий',
}

export const REQ_STATUS_LABELS: Record<RequirementStatus, string> = {
  draft: 'Черновик',
  needs_fix: 'Нужна правка',
  approved: 'Согласовано',
}

export const ISSUE_TYPE_LABELS: Record<IssueType, string> = {
  conflict: 'Конфликт',
  ambiguity: 'Неоднозначность',
  missing_detail: 'Пробел в деталях',
}

export const SEVERITY_LABELS: Record<IssueSeverity, string> = {
  critical: 'Критично',
  warning: 'Предупреждение',
  info: 'Заметка',
}

export const ISSUE_STATUS_LABELS: Record<IssueStatus, string> = {
  open: 'Открыто',
  resolved: 'Исправлено',
  dismissed: 'Отклонено',
}

export const DOC_STATUS_LABELS: Record<string, string> = {
  pending: 'В очереди',
  processing: 'Индексация',
  ready: 'Готов',
  failed: 'Ошибка',
}

export function formatChars(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)} тыс. симв.`
  return `${count} симв.`
}
