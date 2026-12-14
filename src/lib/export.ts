"use client";

import { getCanvasHandle } from "@/components/editor/canvas/canvasHandle";
import { cloneStrat } from "@/lib/strat/factory";
import { parseStrat, type Strat } from "@/lib/strat/schema";
import { useEditor } from "@/lib/strat/store";
import { getRepository } from "@/lib/storage/indexedDb";

export function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "strat";
}

export function downloadUrl(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export function exportCurrentPhasePng(strat: Strat, phaseIndex: number) {
  const handle = getCanvasHandle();
  if (!handle) throw new Error("The map is not ready yet.");
  const name = strat.phases[phaseIndex]?.name ?? "phase";
  downloadUrl(handle.exportPng(1024), `${slugify(strat.name)}-${slugify(name)}.png`);
}

/** Renders every phase and lays them out on one sheet, each with its title. */
export async function exportAllPhasesPng(strat: Strat) {
  const handle = getCanvasHandle();
  if (!handle) throw new Error("The map is not ready yet.");
  const store = useEditor.getState();
  const original = store.phaseIndex;
  const tile = 768;
  const header = 44;
  const cols = Math.min(strat.phases.length, 3);
  const rows = Math.ceil(strat.phases.length / cols);

  const canvas = document.createElement("canvas");
  canvas.width = cols * tile;
  canvas.height = rows * (tile + header);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#0d121a";
  g.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < strat.phases.length; i++) {
    useEditor.setState({ phaseIndex: i, selectedIds: [] });
    await nextFrame();
    await nextFrame();
    const img = new Image();
    img.src = handle.exportPng(tile);
    await img.decode();
    const x = (i % cols) * tile;
    const y = Math.floor(i / cols) * (tile + header);
    g.fillStyle = "#e2e8f0";
    g.font = "600 22px system-ui, sans-serif";
    g.fillText(`${i + 1}. ${strat.phases[i].name}`, x + 16, y + 30);
    g.drawImage(img, x, y + header, tile, tile);
  }
  useEditor.setState({ phaseIndex: original });
  downloadUrl(canvas.toDataURL("image/png"), `${slugify(strat.name)}-all-phases.png`);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** JSON export embeds uploaded lineup screenshots so the file is self-contained. */
export async function exportJson(strat: Strat) {
  const repo = getRepository();
  const images: Record<string, string> = {};
  for (const phase of strat.phases) {
    for (const o of phase.objects) {
      if (o.type === "lineup" && o.imageId && !images[o.imageId]) {
        const blob = await repo.getImage(o.imageId);
        if (blob) images[o.imageId] = await blobToDataUrl(blob);
      }
    }
  }
  const file = new Blob([JSON.stringify({ app: "exo-strat", strat, images }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(file);
  downloadUrl(url, `${slugify(strat.name)}.exo-strat.json`);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Imports a .json export into the library as a new strat; returns it. */
export async function importJsonFile(file: File): Promise<Strat> {
  const data = JSON.parse(await file.text()) as { strat?: unknown; images?: Record<string, string> };
  const strat = cloneStrat(parseStrat(data.strat ?? data));
  const repo = getRepository();
  for (const [id, dataUrl] of Object.entries(data.images ?? {})) {
    const blob = await (await fetch(dataUrl)).blob();
    await repo.putImage(id, blob);
  }
  await repo.put(strat);
  return strat;
}
