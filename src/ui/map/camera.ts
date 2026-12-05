/** Presentation coordinates only. These functions never validate or derive authored geometry. */
export interface ViewRect { x: number; y: number; width: number; height: number }
export interface PixelSize { width: number; height: number }
export interface Fraction { x: number; y: number }
const finite = (value: number, fallback: number) => Number.isFinite(value) ? value : fallback;
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
export function fitView(bounds: ViewRect, viewport: PixelSize): ViewRect {
  const w = Math.max(1, finite(bounds.width, 1));
  const h = Math.max(1, finite(bounds.height, 1));
  const aspect = Math.max(.05, Math.min(20, Math.max(1, finite(viewport.width,1)) / Math.max(1, finite(viewport.height,1))));
  const width = Math.max(w, h * aspect) * 1.08;
  const height = width / aspect;
  return {x: finite(bounds.x, 0) + (w - width) / 2, y: finite(bounds.y, 0) + (h - height) / 2, width, height};
}
export function normalizeView(view: ViewRect, fit: ViewRect): ViewRect {
  const ratio = clamp(finite(view.width / fit.width, 1), 1 / 32, 8);
  const width = fit.width * ratio, height = fit.height * ratio;
  const cx = clamp(finite(view.x + view.width / 2, fit.x + fit.width / 2), fit.x - fit.width * 4, fit.x + fit.width * 5);
  const cy = clamp(finite(view.y + view.height / 2, fit.y + fit.height / 2), fit.y - fit.height * 4, fit.y + fit.height * 5);
  return {x: cx - width / 2, y: cy - height / 2, width, height};
}
export function zoomView(view: ViewRect, fit: ViewRect, factor: number, anchor: Fraction = {x:.5,y:.5}): ViewRect {
  const scale = clamp(finite(factor, 1), .05, 20);
  const width = clamp(view.width / scale, fit.width / 32, fit.width * 8);
  const height = width * fit.height / fit.width;
  const ax = clamp(finite(anchor.x,.5),0,1), ay = clamp(finite(anchor.y,.5),0,1);
  return normalizeView({x:view.x+(view.width-width)*ax,y:view.y+(view.height-height)*ay,width,height},fit);
}
export function panView(view: ViewRect, fit: ViewRect, dx: number, dy: number): ViewRect {
  return normalizeView({...view,x:view.x-finite(dx,0)*view.width,y:view.y-finite(dy,0)*view.height},fit);
}
/** Largest nice distance (1, 2 or 5 × 10^n mm) no greater than the target screen width. */
export function scaleBar(viewWidth: number, pixels: number): { mm: number; pixels: number; label: string } | null {
  if (!Number.isFinite(viewWidth) || !Number.isFinite(pixels) || viewWidth <= 0 || pixels < 80) return null;
  const max = viewWidth * Math.min(128,pixels*.23) / pixels;
  const base = 10 ** Math.floor(Math.log10(max));
  const mm = (max / base >= 5 ? 5 : max / base >= 2 ? 2 : 1) * base;
  if (!Number.isFinite(mm) || mm <= 0) return null;
  const label = mm >= 1000 ? (mm / 1000).toLocaleString("en-US",{maximumFractionDigits:3})+" m" : mm >= 10 ? (mm / 10).toLocaleString("en-US",{maximumFractionDigits:3})+" cm" : mm.toLocaleString("en-US",{maximumFractionDigits:3})+" mm";
  return {mm,pixels:mm/viewWidth*pixels,label};
}

/** The camera is not geometry. Persist a bounded integer viewport intersection only.
 * Final camera validation and public disclosure bounds remain exclusively domain-owned. */
export function cameraInsideFloor(view:ViewRect|null,floor:ViewRect):{bounds:ViewRect}|null{
  if(!view||![view.x,view.y,view.width,view.height].every(Number.isFinite))return null;
  const x=Math.max(floor.x,Math.floor(view.x)),y=Math.max(floor.y,Math.floor(view.y));
  const right=Math.min(floor.x+floor.width,Math.ceil(view.x+view.width)),bottom=Math.min(floor.y+floor.height,Math.ceil(view.y+view.height));
  if(right<=x||bottom<=y)return null;
  return {bounds:{x,y,width:right-x,height:bottom-y}};
}

