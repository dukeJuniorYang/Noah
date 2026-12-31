import { describe, expect, it } from 'vitest'

import { buildGreeting, DEFAULT_GREETING_TEMPLATES } from '../src/core/greeting'

describe('buildGreeting', () => {
  it('默认模板拼接传入的名称', () => {
    expect(buildGreeting('Noah')).toBe('Hello, Noah')
  })

  it('去除名称首尾空白', () => {
    expect(buildGreeting('  Noah  ')).toBe('Hello, Noah')
  })

  it('空名称回退整句模板', () => {
    expect(buildGreeting('   ')).toBe('Hello from Noah')
  })

  it('自定义模板按占位符替换', () => {
    expect(buildGreeting('Ada', { empty: '未命名', withName: '你好，{name}！' })).toBe(
      '你好，Ada！',
    )
  })

  it('名称里出现占位符不会被二次解释', () => {
    expect(buildGreeting('{name}', { empty: '', withName: 'Hi {name}' })).toBe('Hi {name}')
  })

  it('默认模板常量可被显式传入，结果一致', () => {
    expect(buildGreeting('Ada', DEFAULT_GREETING_TEMPLATES)).toBe(buildGreeting('Ada'))
  })
})
