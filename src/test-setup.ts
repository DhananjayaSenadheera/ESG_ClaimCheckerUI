import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// pdf.js needs a real browser: in tests the report pane loads nothing and draws nothing.
vi.mock('./pdf', () => ({ loadPdf: vi.fn(async () => ({})), renderPage: vi.fn(async () => undefined) }))

// The first look at a page also loads its code, which can be slow on a busy machine.
configure({ asyncUtilTimeout: 3000 })

afterEach(() => cleanup())
