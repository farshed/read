import { JSDOM } from 'jsdom'

const { window } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' })

for (const name of ['window', 'document', 'DOMParser', 'XMLSerializer', 'Node', 'Element', 'HTMLElement'] as const) {
  Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true })
}

Object.defineProperty(globalThis, 'CSS', {
  value: { escape: (value: string) => value.replace(/["\\]/g, '\\$&') },
  configurable: true,
})
