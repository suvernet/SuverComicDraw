/*
 * Файл: js/ui/color.js
 * Назначение: HSL-палитра — квадрат saturation/lightness, слайдер hue,
 * HEX-ввод, недавние цвета, пресеты.
 */
import { state, PRESETS, MAX_RECENT } from '../state.js';
import { hslToHex, hexToHsl } from '../utils.js';
import { showToast } from './toast.js';

let satLightEl, hueSliderEl, satLightCursor, hueCursor;
let colorCurrentSwatch, colorHexInput, colorRecentEl, colorPresetsEl;
let isDraggingSatLight = false, isDraggingHue = false;

export function initColorPicker() {
    satLightEl = document.getElementById('colorSatLight');
    hueSliderEl = document.getElementById('colorHueSlider');
    satLightCursor = document.getElementById('satLightCursor');
    hueCursor = document.getElementById('hueCursor');
    colorCurrentSwatch = document.getElementById('colorCurrentSwatch');
    colorHexInput = document.getElementById('colorHexInput');
    colorRecentEl = document.getElementById('colorRecent');
    colorPresetsEl = document.getElementById('colorPresets');

    // Квадрат S/L
    satLightEl.addEventListener('mousedown', function (e) {
        isDraggingSatLight = true;
        handleSatLightMove(e);
    });

    // Слайдер Hue
    hueSliderEl.addEventListener('mousedown', function (e) {
        isDraggingHue = true;
        const rect = hueSliderEl.getBoundingClientRect();
        const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        state.currentHue = Math.round(y * 360);
        updateColorFromHSL();
    });

    document.addEventListener('mousemove', function (e) {
        if (isDraggingSatLight) handleSatLightMove(e);
        if (isDraggingHue) {
            const rect = hueSliderEl.getBoundingClientRect();
            const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
            state.currentHue = Math.round(y * 360);
            updateColorFromHSL();
        }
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

function handleSatLightMove(e) {
    const rect = satLightEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    state.currentSat = Math.round(x * 100);
    state.currentLight = Math.round((1 - y) * 100);
    updateColorFromHSL();
}

export function updateColorFromHSL() {
    const hex = hslToHex(state.currentHue, state.currentSat, state.currentLight);
    state.currentColor = hex;
    colorCurrentSwatch.style.background = hex;
    colorHexInput.value = hex;
    satLightEl.style.background = 'hsl(' + state.currentHue + ', 100%, 50%)';
    satLightCursor.style.left = state.currentSat + '%';
    satLightCursor.style.top = (100 - state.currentLight) + '%';
    hueCursor.style.top = ((state.currentHue / 360) * 100) + '%';
    // Вызываем обновление свойств через кастомное событие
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