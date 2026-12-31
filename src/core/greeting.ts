/**
 * 生成欢迎文案。
 *
 * 纯函数：不依赖浏览器 / 扩展 API，文案模板由调用方注入（核心层不碰 i18n），
 * 因此可以直接在 Node 下单测。
 */

export const GREETING_NAME_TOKEN = '{name}'

export interface GreetingTemplates {
  /** 名字为空时的整句。 */
  readonly empty: string
  /** 含 `{name}` 占位符的整句。 */
  readonly withName: string
}

export const DEFAULT_GREETING_TEMPLATES: GreetingTemplates = {
  empty: 'Hello from Noah',
  withName: 'Hello, {name}',
}

export function buildGreeting(
  name: string,
  templates: GreetingTemplates = DEFAULT_GREETING_TEMPLATES,
): string {
  const trimmed = name.trim()

  if (trimmed.length === 0) {
    return templates.empty
  }

  return templates.withName.split(GREETING_NAME_TOKEN).join(trimmed)
}
