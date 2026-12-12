import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'
import { renderToPrintHtml } from '../renderer/src/utils/printUtils'
import { ThermalReceipt } from '../renderer/src/components/sales/receipts/ThermalReceipt'
import { PrintingService } from '../main/services/printingService'
import { BrowserWindow } from 'electron'

const mockPrint = vi.fn()
const mockInsertCSS = vi.fn()
const mockExecuteJavaScript = vi.fn()
const mockLoadURL = vi.fn()
const mockDestroy = vi.fn()
const mockIsDestroyed = vi.fn(() => false)
const listeners: Record<string, (...args: any[]) => any> = {}

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => '.')
  },
  BrowserWindow: vi.fn().mockImplementation(() => ({
    loadURL: mockLoadURL,
    destroy: mockDestroy,
    isDestroyed: mockIsDestroyed,
    webContents: {
      on: vi.fn((event: string, cb: (...args: any[]) => any) => {
        listeners[event] = cb
      }),
      insertCSS: mockInsertCSS,
      executeJavaScript: mockExecuteJavaScript,
      print: mockPrint,
      getPrintersAsync: vi.fn().mockResolvedValue([])
    }
  }))
}))

vi.mock('../main/infrastructure/logger', () => ({
  Logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}))

describe('ThermalReceipt print alignment', () => {
  const sampleSale: any = {
    id: 1,
    invoice_number: 'INV-0001',
    sale_date: '2026-11-28T10:00:00.000Z',
    payment_method: 'CASH',
    subtotal: 60000,
    tax_amount: 0,
    discount_amount: 0,
    total_amount: 60000,
    items: [
      {
        product: { name: 'Glycomet GP 1' },
        entered_quantity: 1,
        sale_unit: 'STRIP',
        selling_price: 60000,
        line_total: 60000,
        discount_amount: 0,
        batches: [{ batch_number: '6001' }]
      }
    ]
  }

  it('left-aligns 80mm thermal receipt and constrains printable width without centering', () => {
    const html = renderToPrintHtml(
      <ThermalReceipt sale={sampleSale} settings={{ pharmacy_name: 'NovoPharma', receipt_width: '80' }} />
    )

    expect(html).toContain('size: 80mm auto;')
    expect(html).toContain('max-width: 72mm !important;')
    expect(html).toContain('padding: 2mm 2mm 2mm 4mm !important;')
    expect(html).toContain('table-layout: fixed;')
    expect(html).not.toContain('margin: 0 auto')
  })

  it('left-aligns 58mm thermal receipt and constrains printable width', () => {
    const html = renderToPrintHtml(
      <ThermalReceipt sale={sampleSale} settings={{ pharmacy_name: 'NovoPharma', receipt_width: '58' }} />
    )

    expect(html).toContain('size: 58mm auto;')
    expect(html).toContain('max-width: 48mm !important;')
    expect(html).toContain('padding: 1.5mm 1.5mm 1.5mm 3mm !important;')
    expect(html).not.toContain('margin: 0 auto')
  })
})

describe('PrintingService.printDocument', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const k of Object.keys(listeners)) delete listeners[k]
    mockIsDestroyed.mockReturnValue(false)
    mockInsertCSS.mockResolvedValue('css-key')
    mockExecuteJavaScript.mockResolvedValue(400)
    mockPrint.mockImplementation((_opts, cb) => cb(true, ''))
  })

  it('configures hidden window and micron pageSize for 80mm thermal receipts', async () => {
    const promise = PrintingService.printDocument('<html><body>Receipt</body></html>', {
      deviceName: 'POS-80',
      margins: { marginType: 'printableArea' },
      thermalWidthMm: 80
    })

    expect(BrowserWindow).toHaveBeenCalledWith(
      expect.objectContaining({
        show: false,
        width: Math.round((72 / 25.4) * 96),
        useContentSize: true
      })
    )

    await listeners['did-finish-load']()
    await promise

    expect(mockInsertCSS).toHaveBeenCalledWith(
      'html, body { margin: 0 !important; padding: 0 !important; }'
    )
    expect(mockPrint).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceName: 'POS-80',
        margins: { marginType: 'printableArea' },
        pageSize: {
          width: 80000,
          height: Math.max(60000, Math.ceil((400 / 96) * 25.4 * 1000) + 8000)
        }
      }),
      expect.any(Function)
    )
    expect(mockDestroy).toHaveBeenCalled()
  })

  it('falls back safely when thermal height measurement fails', async () => {
    mockExecuteJavaScript.mockRejectedValueOnce(new Error('DOM unavailable'))

    const promise = PrintingService.printDocument('<html><body>Receipt</body></html>', {
      deviceName: 'POS-58',
      margins: { marginType: 'none' },
      thermalWidthMm: 58
    })

    await listeners['did-finish-load']()
    await promise

    expect(mockPrint).toHaveBeenCalledWith(
      expect.objectContaining({
        pageSize: { width: 58000, height: 297000 }
      }),
      expect.any(Function)
    )
  })

  it('preserves standard A4 printing behavior unchanged', async () => {
    const promise = PrintingService.printDocument('<html><body>Report</body></html>', {
      deviceName: 'HP-Laser',
      pageSize: 'A4',
      landscape: true
    })

    expect(BrowserWindow).toHaveBeenCalledWith({ show: false })
    await listeners['did-finish-load']()
    await promise

    expect(mockInsertCSS).not.toHaveBeenCalled()
    expect(mockPrint).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceName: 'HP-Laser',
        pageSize: 'A4',
        landscape: true,
        margins: { marginType: 'printableArea' }
      }),
      expect.any(Function)
    )
  })
})

