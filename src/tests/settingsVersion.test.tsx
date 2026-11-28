import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SettingsView } from '../renderer/src/components/settings/SettingsView'
import { RELEASE_NOTES } from '../renderer/src/config/releaseNotes'

describe('Settings Version Display & Release Notes', () => {
  const mockUpdate = vi.fn().mockResolvedValue(undefined)
  const mockGetAll = vi.fn()
  const mockGetVersion = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetAll.mockResolvedValue({
      pharmacy_name: 'Test Pharmacy',
      app_version: '1.6.2', // Simulate stale value stored in SQLite
      build_mode: 'Production Build'
    })
    mockGetVersion.mockResolvedValue({
      version: '1.6.3',
      build: 'Production Build'
    })

    Object.defineProperty(window, 'api', {
      value: {
        settings: {
          getAll: mockGetAll,
          getVersion: mockGetVersion,
          update: mockUpdate
        },
        update: {
          onStateChange: vi.fn(),
          removeStateChangeListeners: vi.fn(),
          check: vi.fn(),
          download: vi.fn()
        },
        print: {
          getPrinters: vi.fn().mockResolvedValue([]),
          printDocument: vi.fn()
        }
      },
      writable: true,
      configurable: true
    })
  })

  it('includes v1.6.3 as the latest release note entry', () => {
    expect(RELEASE_NOTES[0].version).toBe('1.6.3')
  })

  it('displays live version from getVersion even if stale app_version exists in settings', async () => {
    render(<SettingsView />)

    const versionEls = await screen.findAllByText(/v1\.6\.3/)
    expect(versionEls.length).toBeGreaterThanOrEqual(2)
  })

  it('does not persist app_version or build_mode when saving settings', async () => {
    render(<SettingsView />)
    await screen.findAllByText(/v1\.6\.3/)

    const saveBtn = screen.getByRole('button', { name: /Save All Settings/i })
    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledTimes(1)
    })

    const savedPayload = mockUpdate.mock.calls[0][0]
    expect(savedPayload.pharmacy_name).toBe('Test Pharmacy')
    expect(savedPayload.app_version).toBeUndefined()
    expect(savedPayload.build_mode).toBeUndefined()
  })
})

