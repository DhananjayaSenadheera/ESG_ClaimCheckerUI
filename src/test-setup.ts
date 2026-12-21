import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

// pdf.js needs a real browser: in tests the report pane loads nothing and draws nothing.
vi.mock('./pdf', () => ({ loadPdf: vi.fn(async () => ({})), renderPage: vi.fn(async () => undefined) }))

afterEach(() => cleanup())
