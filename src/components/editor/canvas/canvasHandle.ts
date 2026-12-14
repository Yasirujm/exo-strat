import type Konva from "konva";

/**
 * Imperative bridge from the React UI (toolbar buttons, autosave, export) to the mounted Konva
 * stage. Only one map canvas is mounted at a time, so a module-level handle is enough.
 */
export interface CanvasHandle {
  stage: Konva.Stage;
  fit(): void;
  zoomBy(factor: number): void;
  /** Image (PNG by default) of the map area at the given output width (defaults to 1024). */
  exportPng(width?: number, mimeType?: "image/png" | "image/webp" | "image/jpeg"): string;
}

let handle: CanvasHandle | null = null;

export function setCanvasHandle(h: CanvasHandle | null) {
  handle = h;
}

export function getCanvasHandle(): CanvasHandle | null {
  return handle;
}

/**
 * Ask the properties panel to focus the text field of an object (new text, double-click). The
 * panel may not be mounted yet when this fires, so the request is also kept until it is consumed.
 */
let pendingTextEdit: string | null = null;

export function requestTextEdit(id: string) {
  pendingTextEdit = id;
  window.dispatchEvent(new CustomEvent("exo:edit-text", { detail: id }));
}

export function consumeTextEdit(id: string): boolean {
  if (pendingTextEdit !== id) return false;
  pendingTextEdit = null;
  return true;
}
