import { setTimeout as pause } from "node:timers/promises";
export function prepareWindow(window) {
  window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.requestAnimationFrame ||= callback => window.setTimeout(callback, 0);
  window.cancelAnimationFrame ||= id => window.clearTimeout(id);
  window.PointerEvent ||= window.MouseEvent;
  window.Element.prototype.scrollIntoView = () => {};
  window.HTMLElement.prototype.hasPointerCapture ||= () => false;
  window.HTMLElement.prototype.setPointerCapture ||= () => {};
  window.HTMLElement.prototype.releasePointerCapture ||= () => {};
}
export async function until(check, message = "Workbench UI did not settle") {
  for (let i = 0; i < 150; i++) { if (check()) return; await pause(20); }
  throw new Error(message);
}
export function tab(window, text) {
  const target = [...window.document.querySelectorAll('[role="tab"]')].find(node => node.textContent.trim() === text);
  if (!target) throw new Error("Missing tab: " + text);
  target.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
  target.click();
}
export function closeSheet(window) {
  window.document.querySelector('[data-slot="sheet-close"]')?.click();
  // The stock sheet renders its close primitive without data-slot.
  if (window.document.querySelector('[data-slot="sheet-content"]')) {
    const button = [...window.document.querySelectorAll('[data-slot="sheet-content"] button')].find(node => node.textContent.trim() === "Close");
    button?.click();
  }
}
