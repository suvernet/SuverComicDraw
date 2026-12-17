/*
 * Файл: js/ui/statusbar.js
 * Назначение: Статус-бар v3.3 — добавлен блок зума в футере.
 */
import { state } from '../state.js';

const toolNames = { brush: 'Кисть', eraser: 'Ластик', panel: 'Панель', text: 'Текст' };

export function updateCursorCoords(x, y) {
    const sx = document.getElementById('statusX');
    const sy = document.getElementById('statusY');
    if (sx) sx.textContent = x;
    if (sy) sy.textContent = y;
}

export function updateCanvasInfo() {
    const el = document.getElementById('statusCanvas');
    if (el) el.textContent = state.CANVAS_W + 'x' + state.CANVAS_H;
}

export function updateCounts() {
    const p = document.getElementById('statusPanels');
    const l = document.getElementById('statusLayers');
    if (p) p.textContent = state.panelStates.length;
    if (l) l.textContent = state.layers.length;
}

export function updateToolInfo() {
    const t = document.getElementById('statusTool');
    const c = document.getElementById('statusColor');
    const cs = document.getElementById('statusColorSwatch');
    const th = document.getElementById('statusThickness');
    if (t) t.textContent = toolNames[state.currentTool] || state.currentTool;
    if (c) c.textContent = state.currentColor;
    if (cs) cs.style.background = state.currentColor;
    if (th) th.textContent = state.currentThickness + ' px';
}

export function updateZoomUI() {
    const el = document.getElementById('zoomLevelText');
    if (el) el.textContent = Math.round(state.currentZoom * 100) + '%';
}

export function markSaved() {
    const wrap = document.getElementById('statusSaved');
    const txt = document.getElementById('statusSavedText');
    if (!wrap || !txt) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    txt.textContent = 'Автосохранено ' + hh + ':' + mm;
    wrap.classList.add('flash');
    setTimeout(() => wrap.classList.remove('flash'), 600);
}