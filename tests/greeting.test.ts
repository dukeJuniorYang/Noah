import { describe, expect, it } from 'vitest'

import { buildGreeting } from '../src/shared/greeting'

describe('buildGreeting', () => {
  it('拼接传入的名称', () => {
    expect(buildGreeting('Noah')).toBe('Hello, Noah')
  })

  it('去除名称首尾空白', () => {
    expect(buildGreeting('  Noah  ')).toBe('Hello, Noah')
  })

  it('空名称回退默认文案', () => {
    expect(buildGreeting('   ')).toBe('Hello from Noah')
  })
})
