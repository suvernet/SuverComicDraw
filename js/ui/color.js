/* Файл: js/ui/color.js
 * Назначение: HSL-палитра — квадрат saturation/brightness (HSV-вид), слайдер hue,
 * HEX-ввод, недавние цвета, пресеты.
 * v3.4.1 — квадрат пересчитан на HSV (правый верх = чистый цвет, низ = чёрный).
 * state по-прежнему хранит HSL (совместимость с utils.js и localStorage).
 */

import { state, PRESETS, MAX_RECENT } from '../state.js';
import { hslToHex, hexToHsl } from '../utils.js';
import { showToast } from './toast.js';

let satLightEl, hueSliderEl, satLightCursor, hueCursor;
let colorCurrentSwatch, colorHexInput, colorRecentEl, colorPresetsEl;
let isDraggingSatLight = false, isDraggingHue = false;

// --- Локальные конвертеры HSV <-> HSL (s,v,hsl-параметры в %, hue в градусах) ---
function hsvToHsl(h, s, v) {
    s /= 100; v /= 100;
    const l = v * (1 - s / 2);
    const sl = (l <= 0 || l >= 1) ? 0 : (v - l) / Math.min(l, 1 - l);
    return { h: h, s: Math.round(sl * 100), l: Math.round(l * 100) };
}

function hslToHsv(h, s, l) {
    s /= 100; l /= 100;
    const v = l + s * Math.min(l, 1 - l);
    const sv = (v === 0) ? 0 : 2 * (1 - l / v);
    return { h: h, s: Math.round(sv * 100), v: Math.round(v * 100) };
}

export function initColorPicker() {
    satLightEl = document.getElementById('colorSatLight');
    hueSliderEl = document.getElementById('colorHueSlider');
    satLightCursor = document.getElementById('satLightCursor');
    hueCursor = document.getElementById('hueCursor');
    colorCurrentSwatch = document.getElementById('colorCurrentSwatch');
    colorHexInput = document.getElementById('colorHexInput');
    colorRecentEl = document.getElementById('colorRecent');
    colorPresetsEl = document.getElementById('colorPresets');

    // Квадрат S/V
    satLightEl.addEventListener('mousedown', function (e) {
        isDraggingSatLight = true;
        handleSatLightMove(e);
    });

    // Слайдер Hue
    hueSliderEl.addEventListener('mousedown', function (e) {
        isDraggingHue = true;
        handleHueMove(e);
    });

    document.addEventListener('mousemove', function (e) {
        if (isDraggingSatLight) handleSatLightMove(e);
        if (isDraggingHue) handleHueMove(e);
    });

    document.addEventListener('mouseup', function () {
        if (isDraggingSatLight || isDraggingHue) {
            isDraggingSatLight = false;
            isDraggingHue = false;
            addRecentColor(state.currentColor);
        }
    });

    colorHexInput.addEventListener('change', function () {
        let hex = colorHexInput.value.trim();
        if (!hex.startsWith('#')) hex = '#' + hex;
        if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
            const hsl = hexToHsl(hex);
            state.currentHue = hsl.h;
            state.currentSat = hsl.s;
            state.currentLight = hsl.l;
            addRecentColor(hex);
            updateColorFromHSL();
        }
    });

    updateColorFromHSL();
    renderPresets();
    renderRecentColors();
}

// Движение по квадрату: X = saturation, Y = brightness (сверху вниз 100 -> 0)
function handleSatLightMove(e) {
    const rect = satLightEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const sat = Math.round(x * 100);
    const val = Math.round((1 - y) * 100); // верх = 100 (чистый цвет), низ = 0 (чёрный)
    // Конвертируем HSV -> HSL и пишем в state (state остаётся HSL)
    const hsl = hsvToHsl(state.currentHue, sat, val);
    state.currentSat = hsl.s;
    state.currentLight = hsl.l;
    updateColorFromHSL();
}

function handleHueMove(e) {
    const rect = hueSliderEl.getBoundingClientRect();
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    state.currentHue = Math.round(y * 360);
    updateColorFromHSL();
}

export function updateColorFromHSL() {
    const hex = hslToHex(state.currentHue, state.currentSat, state.currentLight);
    state.currentColor = hex;
    colorCurrentSwatch.style.background = hex;
    colorHexInput.value = hex;
    satLightEl.style.background = 'hsl(' + state.currentHue + ', 100%, 50%)';

    // Позиция кружка считаем в HSV-координатах (чтобы совпало с картинкой)
    const hsv = hslToHsv(state.currentHue, state.currentSat, state.currentLight);
    satLightCursor.style.left = hsv.s + '%';
    satLightCursor.style.top = (100 - hsv.v) + '%'; // v=100 -> top=0 (верх), v=0 -> top=100 (низ)
    hueCursor.style.top = ((state.currentHue / 360) * 100) + '%';

    document.dispatchEvent(new CustomEvent('colorChanged'));
}

export function addRecentColor(hex) {
    state.recentColors = state.recentColors.filter(function (c) { return c !== hex; });
    state.recentColors.unshift(hex);
    if (state.recentColors.length > MAX_RECENT) state.recentColors.pop();
    renderRecentColors();
}

export function renderRecentColors() {
    colorRecentEl.innerHTML = '';
    state.recentColors.forEach(function (hex) {
        const sw = document.createElement('div');
        sw.className = 'color-swatch';
        sw.style.background = hex;
        sw.addEventListener('click', function () {
            const hsl = hexToHsl(hex);
            state.currentHue = hsl.h;
            state.currentSat = hsl.s;
            state.currentLight = hsl.l;
            updateColorFromHSL();
        });
        colorRecentEl.appendChild(sw);
    });
}

function renderPresets() {
    colorPresetsEl.innerHTML = '';
    PRESETS.forEach(function (hex) {
        const sw = document.createElement('div');
        sw.className = 'color-swatch';
        sw.style.background = hex;
        sw.addEventListener('click', function () {
            const hsl = hexToHsl(hex);
            state.currentHue = hsl.h;
            state.currentSat = hsl.s;
            state.currentLight = hsl.l;
            updateColorFromHSL();
        });
        colorPresetsEl.appendChild(sw);
    });
}