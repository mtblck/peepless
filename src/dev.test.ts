// @vitest-environment jsdom
// @vitest-environment-options {"url": "http://localhost:5173/"}
import { expect, it, vi } from 'vitest'
import { start } from './index'

it('says once on localhost why nothing is counted, and sends nothing', () => {
  const beacon = vi.fn()
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon })
  const info = vi.spyOn(console, 'info').mockImplementation(() => {})
  start({ project: 'my-app', host: 'example.com' })
  expect(info).toHaveBeenCalledWith('peepless: not counting here (not the live site); it counts only on example.com.')
  expect(beacon).not.toHaveBeenCalled()
})
