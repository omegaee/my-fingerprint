import { runInNewContext } from 'node:vm'
import test from 'node:test'
import assert from 'node:assert/strict'

import { isWindowCallReceiver, createRefreshRateScheduler } from '../src/core/refresh-rate.ts'

function createMockWindow() {
  let nextNativeId = 0
  const pending = new Map()

  const win = {
    requestAnimationFrame(callback) {
      const id = ++nextNativeId
      pending.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      pending.delete(id)
    },
    setTimeout(callback) {
      callback()
      return 0
    },
  }

  return {
    win: win,
    pending,
    flush(timestamp) {
      const batch = Array.from(pending.values())
      pending.clear()
      for (const callback of batch) callback(timestamp)
    },
  }
}

function collectTimestamps(refreshRate, nativeRate, duration = 1000) {
  const mock = createMockWindow()
  const scheduler = createRefreshRateScheduler(mock.win, refreshRate)
  const timestamps = []
  const callback = (timestamp) => {
    timestamps.push(timestamp)
    scheduler.requestAnimationFrame(callback)
  }

  scheduler.requestAnimationFrame(callback)
  const nativeInterval = 1000 / nativeRate
  for (let timestamp = 0; timestamp <= duration; timestamp += nativeInterval) {
    mock.flush(timestamp)
  }
  return timestamps
}

test('RAF timestamps use the configured interval on a faster native display', () => {
  const timestamps = collectTimestamps(60, 144)
  assert.ok(timestamps.length > 20)
  for (let i = 1; i < timestamps.length; i++) {
    assert.ok(Math.abs((timestamps[i] - timestamps[i - 1]) - 1000 / 60) < 1e-6)
  }
})

test('RAF timestamps can report a configured rate above native display cadence', () => {
  const timestamps = collectTimestamps(120, 60)
  assert.ok(timestamps.length > 20)
  for (let i = 1; i < timestamps.length; i++) {
    assert.ok(Math.abs((timestamps[i] - timestamps[i - 1]) - 1000 / 120) < 1e-6)
  }
})

test('callbacks queued in the same frame share one timestamp', () => {
  const mock = createMockWindow()
  const scheduler = createRefreshRateScheduler(mock.win, 60)
  const timestamps = []

  scheduler.requestAnimationFrame((timestamp) => timestamps.push(timestamp))
  scheduler.requestAnimationFrame((timestamp) => timestamps.push(timestamp))
  mock.flush(10)

  assert.deepEqual(timestamps, [10, 10])
})

test('cancelAnimationFrame removes a pending callback and cancels the native frame', () => {
  const mock = createMockWindow()
  const scheduler = createRefreshRateScheduler(mock.win, 60)
  let called = false

  const id = scheduler.requestAnimationFrame(() => { called = true })
  scheduler.cancelAnimationFrame(id)
  mock.flush(10)

  assert.equal(called, false)
  assert.equal(mock.pending.size, 0)
})

test('callbacks requested during dispatch run on the next native frame', () => {
  const mock = createMockWindow()
  const scheduler = createRefreshRateScheduler(mock.win, 60)
  const timestamps = []

  scheduler.requestAnimationFrame((timestamp) => {
    timestamps.push(timestamp)
    scheduler.requestAnimationFrame((nextTimestamp) => timestamps.push(nextTimestamp))
  })

  mock.flush(10)
  assert.deepEqual(timestamps, [10])
  mock.flush(30)
  assert.deepEqual(timestamps, [10, 10 + 1000 / 60])
})


test('bare global RAF calls are recognized as calls on the current Window', () => {
  const win = {}
  let receiver

  const raf = new Proxy(() => {}, {
    apply(target, thisArg, args) {
      receiver = thisArg
    },
  })

  runInNewContext('requestAnimationFrame(() => {})', {
    requestAnimationFrame: raf,
  })

  assert.equal(receiver, undefined)
  assert.equal(isWindowCallReceiver(receiver, win), true)
})

test('explicit foreign and null receivers are not treated as the current Window', () => {
  const win = {}
  assert.equal(isWindowCallReceiver(win, win), true)
  assert.equal(isWindowCallReceiver({}, win), false)
  assert.equal(isWindowCallReceiver(null, win), false)
})
