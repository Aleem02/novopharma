import { BrowserWindow, PrinterInfo } from "electron";
import { Logger } from "../infrastructure/logger";

export interface PrintOptions {
  silent?: boolean;
  deviceName?: string;
  copies?: number;
  margins?: { marginType: "default" | "none" | "printableArea" | "custom" };
  landscape?: boolean;
  thermalWidthMm?: 58 | 80;
  pageSize?:
    | "A4"
    | "A5"
    | "Letter"
    | "Legal"
    | "Custom"
    | { width: number; height: number };
}

export class PrintingService {
  static async getPrinters(): Promise<PrinterInfo[]> {
    // If there's already a main window, we can use its webContents, but creating a temporary one is safe.
    const win = new BrowserWindow({ show: false });
    try {
      const printers = await win.webContents.getPrintersAsync();
      return printers;
    } catch (error) {
      Logger.error("PrintingService", "Failed to get printers", error);
      return [];
    } finally {
      if (!win.isDestroyed()) {
        win.destroy();
      }
    }
  }

  static async printDocument(
    html: string,
    options: PrintOptions,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let isSettled = false;
      const thermalWidthMm = options.thermalWidthMm;
      const printableWidthMm = thermalWidthMm
        ? thermalWidthMm === 58
          ? 48
          : 72
        : undefined;
      const win = new BrowserWindow(
        printableWidthMm
          ? {
              show: false,
              width: Math.round((printableWidthMm / 25.4) * 96),
              height: 800,
              useContentSize: true,
            }
          : { show: false },
      );

      const cleanup = () => {
        if (!win.isDestroyed()) {
          win.destroy();
        }
      };

      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

      win.webContents.on("did-finish-load", async () => {
        if (isSettled || win.isDestroyed()) return;

        let resolvedPageSize = options.pageSize;
        if (thermalWidthMm && !resolvedPageSize) {
          try {
            await win.webContents.insertCSS(
              "html, body { margin: 0 !important; padding: 0 !important; }",
            );
            const contentHeightPx: number =
              await win.webContents.executeJavaScript(
                "Math.ceil(Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0))",
              );
            const measuredMicrons = Math.ceil(
              (contentHeightPx / 96) * 25.4 * 1000,
            );
            resolvedPageSize = {
              width: thermalWidthMm * 1000,
              height: Math.max(60000, measuredMicrons + 8000),
            };
          } catch (measureErr) {
            Logger.warn(
              "PrintingService",
              "Failed to measure thermal receipt height; using fallback page size",
              measureErr,
            );
            resolvedPageSize = {
              width: thermalWidthMm * 1000,
              height: 297000,
            };
          }
        }

        if (isSettled || win.isDestroyed()) return;

        const printOpts: Electron.WebContentsPrintOptions = {
          silent: options.silent ?? true,
          printBackground: true,
          deviceName: options.deviceName,
          copies: options.copies ?? 1,
          margins: options.margins ?? { marginType: "printableArea" },
          landscape: options.landscape ?? false,
          pageSize: resolvedPageSize as any,
        };

        win.webContents.print(printOpts, (success, failureReason) => {
          if (isSettled) return;
          isSettled = true;
          cleanup();

          if (!success && failureReason !== "cancelled") {
            Logger.error("PrintingService", `Print failed: ${failureReason}`);
            reject(new Error(`Print failed: ${failureReason}`));
          } else {
            resolve();
          }
        });
      });

      win.webContents.on("did-fail-load", (e, errorCode, errorDescription) => {
        if (isSettled) return;
        isSettled = true;
        cleanup();

        Logger.error(
          "PrintingService",
          `Failed to load HTML for printing: ${errorDescription}`,
        );
        reject(
          new Error(`Failed to load HTML for printing: ${errorDescription}`),
        );
      });
    });
  }
}
