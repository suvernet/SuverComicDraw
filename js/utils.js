/*
 * Файл: js/utils.js
 * Назначение: Утилиты — координаты с учётом зума, поиск панели,
 * клонирование состояния, конвертация цветов HSL↔HEX.
 */
import { state, konva } from './state.js';

export function getCanvasCoords() {
    const pos = konva.stage.getPointerPosition();
    if (!pos) return { x: 0, y: 0 };
    const scale = konva.stage.scale();
    const stagePos = konva.stage.position();
    return {
        x: (pos.x - stagePos.x) / scale.x,
        y: (pos.y - stagePos.y) / scale.y
    };
}

export function findPanelAt(x, y) {
    for (let i = state.panelStates.length - 1; i >= 0; i--) {
        const p = state.panelStates[i];
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
            return { index: i, state: p };
        }
    }
    return null;
}

export function makePanelState(x, y, w, h, color) {
    return { x, y, w, h, color };
}

export function makeLineState(points, stroke, strokeWidth, panelIndex) {
    return { points, stroke, strokeWidth, panelIndex: panelIndex !== undefined ? panelIndex : null };
}

export function cloneState() {
    return {
        panels: JSON.parse(JSON.stringify(state.panelStates)),
        layers: JSON.parse(JSON.stringify(state.layers)),
        activeLayerId: state.activeLayerId,
    };
}

export function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    const a = s * Math.min(l, 1 - l);
    const f = n => {
        const k = (n + h / 30) % 12;
        const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
        return Math.round(255 * color).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
}

export function hexToHsl(hex) {
    let r = parseInt(hex.slice(1, 3), 16) / 255;
    let g = parseInt(hex.slice(3, 5), 16) / 255;
    let b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;
    if (max === min) { h = s = 0; }
    else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}