import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { storage } from 'wxt/utils/storage'

import { DEFAULT_SETTINGS } from '@/core/settings'
import {
  createPluginRepository,
  loadPluginRegistry,
  PLUGIN_STORAGE_KEY,
} from '@/runtime/plugin-storage'
import { createSettingsRepository, SETTINGS_STORAGE_KEY } from '@/runtime/storage'

/**
 * 插件仓储走官方测试环境（`WxtVitest()` + `fakeBrowser`），测的是真实适配器：
 * 清单来自随包 JSON，安装态来自 `local:noahPlugins`，状态推导在 core。
 */
/**
 * 清单条数一律从源数据派生：加一条内置插件不需要改任何断言。
 * `loadPluginRegistry()` 是纯读 JSON，模块级取一次即可。
 */
const REGISTRY_COUNT = loadPluginRegistry().length

describe('createPluginRepository', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('内置清单可加载，且非空', () => {
    expect(loadPluginRegistry()).toHaveLength(REGISTRY_COUNT)
    expect(REGISTRY_COUNT).toBeGreaterThan(0)
  })

  it('空存储时全部为未安装', async () => {
    const views = await createPluginRepository().list()

    expect(views).toHaveLength(REGISTRY_COUNT)
    expect(views.every((view) => view.state === 'available')).toBe(true)
  })

  it('安装后落库并转为已启用', async () => {
    const repo = createPluginRepository()
    const result = await repo.apply('noah.ext.reader-pro', 'install')

    expect(result?.applied).toBe(true)
    expect(result?.view.state).toBe('enabled')
    expect(result?.view.installedAt).toBeGreaterThan(0)

    const stored = await storage.getItem<{ records: Record<string, unknown> }>(PLUGIN_STORAGE_KEY)

    expect(Object.keys(stored?.records ?? {})).toEqual(['noah.ext.reader-pro'])

    const views = await repo.list()

    expect(views.find((view) => view.id === 'noah.ext.reader-pro')?.state).toBe('enabled')
  })

  it('重复安装是 no-op，不重写 installedAt', async () => {
    const repo = createPluginRepository()

    const first = await repo.apply('noah.ext.tab-tidy', 'install')
    const second = await repo.apply('noah.ext.tab-tidy', 'install')

    expect(second?.applied).toBe(false)
    expect(second?.view.installedAt).toBe(first?.view.installedAt)
  })

  it('停用与重新启用只改开关，记录不丢', async () => {
    const repo = createPluginRepository()

    await repo.apply('noah.theme.aqua', 'install')

    const disabled = await repo.apply('noah.theme.aqua', 'disable')

    expect(disabled?.applied).toBe(true)
    expect(disabled?.view.state).toBe('disabled')

    const enabled = await repo.apply('noah.theme.aqua', 'enable')

    expect(enabled?.applied).toBe(true)
    expect(enabled?.view.state).toBe('enabled')
  })

  it('卸载删除记录并回到未安装', async () => {
    const repo = createPluginRepository()

    await repo.apply('noah.ext.focus-guard', 'install')

    const result = await repo.apply('noah.ext.focus-guard', 'uninstall')

    expect(result?.applied).toBe(true)
    expect(result?.view.state).toBe('available')
    expect(result?.view.installedAt).toBeNull()

    const stored = await storage.getItem<{ records: Record<string, unknown> }>(PLUGIN_STORAGE_KEY)

    expect(stored?.records).toEqual({})
  })

  it('未知 id 返回 null 且不写存储', async () => {
    const repo = createPluginRepository()

    await expect(repo.apply('noah.ext.not-exist', 'install')).resolves.toBeNull()
    await expect(storage.getItem(PLUGIN_STORAGE_KEY)).resolves.toBeNull()
  })

  it('读时丢弃孤儿与结构非法的记录', async () => {
    await storage.setItem(PLUGIN_STORAGE_KEY, {
      schemaVersion: 1,
      records: {
        'noah.ext.reader-pro': { version: '2.0.1', enabled: true, installedAt: 100 },
        'noah.ext.removed': { version: '1.0.0', enabled: true, installedAt: 100 },
        'noah.ext.quick-note': { version: '0.9.4', enabled: 'yes', installedAt: 100 },
      },
    })

    const views = await createPluginRepository().list()

    expect(views.find((view) => view.id === 'noah.ext.reader-pro')?.state).toBe('enabled')
    expect(views.find((view) => view.id === 'noah.ext.quick-note')?.state).toBe('available')
    expect(views).toHaveLength(REGISTRY_COUNT)
  })

  it('插件写入不影响设置键', async () => {
    const repo = createPluginRepository()

    await repo.apply('noah.ext.palette', 'install')
    await repo.apply('noah.ext.palette', 'disable')

    await expect(createSettingsRepository().read()).resolves.toEqual(DEFAULT_SETTINGS)
    await expect(storage.getItem(SETTINGS_STORAGE_KEY)).resolves.toBeNull()
  })

  it('列表顺序跟随注册表，不随安装变化', async () => {
    const repo = createPluginRepository()
    const before = (await repo.list()).map((view) => view.id)

    await repo.apply('noah.theme.sunset', 'install')

    const after = (await repo.list()).map((view) => view.id)

    expect(after).toEqual(before)
  })

  it('多插件各自独立，互不干扰', async () => {
    const repo = createPluginRepository()

    await repo.apply('noah.ext.link-cleaner', 'install')
    await repo.apply('noah.ext.tab-suspender', 'install')
    await repo.apply('noah.ext.link-cleaner', 'disable')

    const views = await repo.list()

    expect(views.find((view) => view.id === 'noah.ext.link-cleaner')?.state).toBe('disabled')
    expect(views.find((view) => view.id === 'noah.ext.tab-suspender')?.state).toBe('enabled')
  })
})
