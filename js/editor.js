const CANVAS_W = 1200;
const CANVAS_H = 800;
const MAX_HISTORY = 50;

let currentTool = 'brush';
let currentColor = '#000000';
let currentThickness = 4;
let isDrawing = false;
let currentLine = null;
let activePanel = null;
let history = [];
let historyStep = -1;
let panelStates = [];
let selectedPanelIndex = -1;
let editingPanelIndex = -1;

// Слои
let layers = [{ id: 1, name: 'Слой 1', visible: true, lines: [] }];
let activeLayerId = 1;
let nextLayerId = 2;
// Цветовой picker
let currentHue = 0;
let currentSat = 0;
let currentLight = 0;
let recentColors = [];
const MAX_RECENT = 8;

const stage = new Konva.Stage({
    container: 'canvas-container',
    width: CANVAS_W,
    height: CANVAS_H,
});

const backgroundLayer = new Konva.Layer();
const panelLayer = new Konva.Layer();
const drawingLayer = new Konva.Layer();

stage.add(backgroundLayer);
stage.add(panelLayer);
stage.add(drawingLayer);

const bgRect = new Konva.Rect({
    width: CANVAS_W,
    height: CANVAS_H,
    fill: '#ffffff',
});
backgroundLayer.add(bgRect);
backgroundLayer.draw();

// === СОСТОЯНИЕ ===
function makePanelState(x, y, w, h, color) {
    return { x, y, w, h, color, lines: [] };
}

function makeLineState(points, stroke, strokeWidth, composite, layerId) {
    return { points, stroke, strokeWidth, composite, layerId: layerId || activeLayerId };
}

function clonePanelStates() {
    return JSON.parse(JSON.stringify(panelStates));
}

function cloneLayers() {
    return JSON.parse(JSON.stringify(layers));
}

// === РЕНДЕР ===
function renderAll() {
    panelLayer.destroyChildren();
    drawingLayer.destroyChildren();

    if (editingPanelIndex >= 0) {
        // Режим редактирования одной панели
        const p = panelStates[editingPanelIndex];
        if (!p) { editingPanelIndex = -1; renderAll(); return; }

        // Масштабируем панель по центру холста
        const padding = 60;
        const scale = Math.min((CANVAS_W - padding * 2) / p.w, (CANVAS_H - padding * 2) / p.h);
        const offsetX = (CANVAS_W - p.w * scale) / 2;
        const offsetY = (CANVAS_H - p.h * scale) / 2;

        // Рамка панели
        const group = new Konva.Group({ x: p.x, y: p.y });
        const fillRect = new Konva.Rect({ width: p.w, height: p.h, fill: '#ffffff' });
        const borderRect = new Konva.Rect({
            width: p.w, height: p.h,
            stroke: p.color, strokeWidth: 4 / scale,
            fill: 'transparent',
        });
        group.add(fillRect);
        group.add(borderRect);
        group.scale({ x: scale, y: scale });
        group.x(offsetX / scale);
        group.y(offsetY / scale);
        panelLayer.add(group);

        // Линии по слоям
        layers.forEach(function (layer) {
            if (!layer.visible) return;
            const lineGroup = new Konva.Group({
                x: offsetX, y: offsetY,
                clipFunc: function (ctx) {
                    ctx.beginPath();
                    ctx.rect(0, 0, p.w * scale, p.h * scale);
                },
            });
            layer.lines.forEach(function (ln) {
                const line = new Konva.Line({
                    points: ln.points.map(function (v, i) {
                        return i % 2 === 0 ? v * scale : v * scale;
                    }),
                    stroke: ln.stroke,
                    strokeWidth: ln.strokeWidth * scale,
                    globalCompositeOperation: ln.composite,
                    lineCap: 'round',
                    lineJoin: 'round',
                });
                lineGroup.add(line);
            });
            drawingLayer.add(lineGroup);
        });
    } else {
        // Режим раскадровки
        panelStates.forEach(function (state) {
            const group = new Konva.Group({ x: state.x, y: state.y });
            const fillRect = new Konva.Rect({ width: state.w, height: state.h, fill: '#ffffff' });
            const borderRect = new Konva.Rect({
                width: state.w, height: state.h,
                stroke: state.color, strokeWidth: 3,
                fill: 'transparent',
            });
            group.add(fillRect);
            group.add(borderRect);
            panelLayer.add(group);

            layers.forEach(function (layer) {
                if (!layer.visible) return;
                const lineGroup = new Konva.Group({
                    x: state.x, y: state.y,
                    clipFunc: function (ctx) {
                        ctx.beginPath();
                        ctx.rect(0, 0, state.w, state.h);
                    },
                });
                layer.lines.forEach(function (ln) {
                    const line = new Konva.Line({
                        points: ln.points,
                        stroke: ln.stroke,
                        strokeWidth: ln.strokeWidth,
                        globalCompositeOperation: ln.composite,
                        lineCap: 'round',
                        lineJoin: 'round',
                    });
                    lineGroup.add(line);
                });
                drawingLayer.add(lineGroup);
            });
        });
    }

    panelLayer.draw();
    drawingLayer.draw();
    renderLayersUI();
    updateBackButton();
}

function updateBackButton() {
    const btn = document.getElementById('backToOverviewBtn');
    btn.style.display = editingPanelIndex >= 0 ? 'flex' : 'none';
}

// === НАЙТИ ПАНЕЛЬ ===
function findPanelAt(x, y) {
    for (let i = panelStates.length - 1; i >= 0; i--) {
        const p = panelStates[i];
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
            return { index: i, state: p };
        }
    }
    return null;
}

// === РИСОВАНИЕ ===
stage.on('mousedown touchstart', function (e) {
    const pos = stage.getPointerPosition();

    if (currentTool === 'brush' || currentTool === 'eraser') {
        let targetPanel = null;
        if (editingPanelIndex >= 0) {
            targetPanel = { index: editingPanelIndex, state: panelStates[editingPanelIndex] };
        } else {
            targetPanel = findPanelAt(pos.x, pos.y);
        }

        isDrawing = true;
        activePanel = targetPanel;

        let localX, localY;
        if (targetPanel) {
            if (editingPanelIndex >= 0) {
                const p = targetPanel.state;
                const padding = 60;
                const scale = Math.min((CANVAS_W - padding * 2) / p.w, (CANVAS_H - padding * 2) / p.h);
                const offsetX = (CANVAS_W - p.w * scale) / 2;
                const offsetY = (CANVAS_H - p.h * scale) / 2;
                localX = (pos.x - offsetX) / scale;
                localY = (pos.y - offsetY) / scale;
            } else {
                localX = pos.x - targetPanel.state.x;
                localY = pos.y - targetPanel.state.y;
            }
        } else {
            localX = pos.x;
            localY = pos.y;
        }

        const composite = currentTool === 'eraser' ? 'destination-out' : 'source-over';
        const stroke = currentTool === 'eraser' ? '#ffffff' : currentColor;

        currentLine = new Konva.Line({
            stroke: stroke,
            strokeWidth: currentThickness,
            globalCompositeOperation: composite,
            lineCap: 'round',
            lineJoin: 'round',
            points: [localX, localY],
        });
        drawingLayer.add(currentLine);
        drawingLayer.draw();
    }
});

stage.on('mousemove touchmove', function (e) {
    if (!isDrawing || !currentLine) return;
    const pos = stage.getPointerPosition();

    let localX, localY;
    if (activePanel) {
        if (editingPanelIndex >= 0) {
            const p = activePanel.state;
            const padding = 60;
            const scale = Math.min((CANVAS_W - padding * 2) / p.w, (CANVAS_H - padding * 2) / p.h);
            const offsetX = (CANVAS_W - p.w * scale) / 2;
            const offsetY = (CANVAS_H - p.h * scale) / 2;
            localX = (pos.x - offsetX) / scale;
            localY = (pos.y - offsetY) / scale;
        } else {
            localX = pos.x - activePanel.state.x;
            localY = pos.y - activePanel.state.y;
        }
    } else {
        localX = pos.x;
        localY = pos.y;
    }

    const pts = currentLine.points().concat([localX, localY]);
    currentLine.points(pts);
    drawingLayer.batchDraw();
});

stage.on('mouseup touchend', function (e) {
    if (!isDrawing || !currentLine) return;
    isDrawing = false;

    const lineState = makeLineState(
        currentLine.points(),
        currentLine.stroke(),
        currentLine.strokeWidth(),
        currentLine.globalCompositeOperation(),
        activeLayerId
    );

    if (activePanel) {
        // Находим слой и добавляем линию в его состояние
        const layer = layers.find(function (l) { return l.id === activeLayerId; });
        if (layer) layer.lines.push(lineState);
    }

    currentLine = null;
    activePanel = null;
    saveHistory();
});

// === ПЕРЕМЕЩЕНИЕ / РЕСАЙЗ / СОЗДАНИЕ ПАНЕЛЕЙ (только в режиме раскадровки) ===
let isDraggingPanel = false;
let dragPanelIndex = -1;
let dragOffsetX = 0;
let dragOffsetY = 0;

let isResizingPanel = false;
let resizePanelIndex = -1;
let resizeStartX = 0, resizeStartY = 0, resizeStartW = 0, resizeStartH = 0;

let isCreatingPanel = false;
let createStart = null;
let createPreview = null;

stage.on('mousedown touchstart', function (e) {
    if (editingPanelIndex >= 0) return;
    if (currentTool !== 'panel') return;

    const pos = stage.getPointerPosition();
    const panel = findPanelAt(pos.x, pos.y);

    if (panel && selectedPanelIndex >= 0 && selectedPanelIndex === panel.index) {
        const p = panelStates[selectedPanelIndex];
        const cornerSize = 20;
        if (Math.abs(pos.x - (p.x + p.w)) < cornerSize && Math.abs(pos.y - (p.y + p.h)) < cornerSize) {
            isResizingPanel = true;
            resizePanelIndex = selectedPanelIndex;
            resizeStartX = pos.x; resizeStartY = pos.y;
            resizeStartW = p.w; resizeStartH = p.h;
            return;
        }
    }

    if (panel) {
        isDraggingPanel = true;
        dragPanelIndex = panel.index;
        dragOffsetX = pos.x - panel.state.x;
        dragOffsetY = pos.y - panel.state.y;
        selectedPanelIndex = panel.index;
    } else {
        selectedPanelIndex = -1;
        isCreatingPanel = true;
        createStart = pos;
        createPreview = new Konva.Rect({
            x: pos.x, y: pos.y, width: 0, height: 0,
            stroke: currentColor, strokeWidth: 2,
            dash: [5, 5], fill: 'rgba(254, 202, 87, 0.1)',
        });
        panelLayer.add(createPreview);
    }
});

stage.on('mousemove touchmove', function (e) {
    if (editingPanelIndex >= 0) return;

    if (isDraggingPanel && dragPanelIndex >= 0) {
        const pos = stage.getPointerPosition();
        panelStates[dragPanelIndex].x = pos.x - dragOffsetX;
        panelStates[dragPanelIndex].y = pos.y - dragOffsetY;
        renderAll();
        return;
    }

    if (isResizingPanel && resizePanelIndex >= 0) {
        const pos = stage.getPointerPosition();
        panelStates[resizePanelIndex].w = Math.max(50, resizeStartW + (pos.x - resizeStartX));
        panelStates[resizePanelIndex].h = Math.max(50, resizeStartH + (pos.y - resizeStartY));
        renderAll();
        return;
    }

    if (isCreatingPanel && createPreview) {
        const pos = stage.getPointerPosition();
        const w = pos.x - createStart.x;
        const h = pos.y - createStart.y;
        createPreview.width(Math.abs(w));
        createPreview.height(Math.abs(h));
        createPreview.x(w < 0 ? pos.x : createStart.x);
        createPreview.y(h < 0 ? pos.y : createStart.y);
        panelLayer.draw();
    }
});

stage.on('mouseup touchend', function (e) {
    if (editingPanelIndex >= 0) return;

    if (isDraggingPanel) {
        isDraggingPanel = false;
        dragPanelIndex = -1;
        saveHistory();
        return;
    }

    if (isResizingPanel) {
        isResizingPanel = false;
        resizePanelIndex = -1;
        saveHistory();
        return;
    }

    if (isCreatingPanel && createPreview) {
        isCreatingPanel = false;
        const x = createPreview.x(), y = createPreview.y();
        const w = createPreview.width(), h = createPreview.height();
        createPreview.destroy();
        createPreview = null;
        if (w >= 50 && h >= 50) {
            panelStates.push(makePanelState(x, y, w, h, currentColor));
            renderAll();
            saveHistory();
            showToast('Панель создана');
        } else {
            panelLayer.draw();
        }
    }
});

// === ИНСТРУМЕНТЫ ===
document.querySelectorAll('.tool-btn[data-tool]').forEach(function (btn) {
    btn.addEventListener('click', function () {
        document.querySelectorAll('.tool-btn[data-tool]').forEach(function (b) {
            b.classList.remove('active');
        });
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
        selectedPanelIndex = -1;
        updateProperties();
        updateCursor();
        renderAll();
    });
});

function updateCursor() {
    if (currentTool === 'panel') {
        stage.container().style.cursor = 'crosshair';
    } else if (currentTool === 'text') {
        stage.container().style.cursor = 'text';
    } else {
        stage.container().style.cursor = 'default';
    }
}

// === ЦВЕТОВОЙ PICKER ===
const satLightEl = document.getElementById('colorSatLight');
const hueSliderEl = document.getElementById('colorHueSlider');
const satLightCursor = document.getElementById('satLightCursor');
const hueCursor = document.getElementById('hueCursor');
const colorCurrentSwatch = document.getElementById('colorCurrentSwatch');
const colorHexInput = document.getElementById('colorHexInput');
const colorRecentEl = document.getElementById('colorRecent');
const colorPresetsEl = document.getElementById('colorPresets');

const PRESETS = ['#000000', '#ffffff', '#808080', '#feca57', '#ff6b6b', '#48dbfb', '#1dd1a1', '#f368e0'];

function hslToHex(h, s, l) {
    s /= 100;
    l /= 100;
    const a = s * Math.min(l, 1 - l);
    const f = n => {
        const k = (n + h / 30) % 12;
        const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
        return Math.round(255 * color).toString(16).padStart(2, '0');
    };
    return '#' + f(0) + f(8) + f(4);
}

function hexToHsl(hex) {
    let r = parseInt(hex.slice(1, 3), 16) / 255;
    let g = parseInt(hex.slice(3, 5), 16) / 255;
    let b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;
    if (max === min) {
        h = s = 0;
    } else {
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

function updateColorFromHSL() {
    const hex = hslToHex(currentHue, currentSat, currentLight);
    currentColor = hex;
    colorCurrentSwatch.style.background = hex;
    colorHexInput.value = hex;
    satLightEl.style.background = `hsl(${currentHue}, 100%, 50%)`;
    satLightCursor.style.left = currentSat + '%';
    satLightCursor.style.top = (100 - currentLight) + '%';
    hueCursor.style.top = ((currentHue / 360) * 100) + '%';
    updateProperties();
}

function addRecentColor(hex) {
    recentColors = recentColors.filter(c => c !== hex);
    recentColors.unshift(hex);
    if (recentColors.length > MAX_RECENT) recentColors.pop();
    renderRecentColors();
}

function renderRecentColors() {
    colorRecentEl.innerHTML = '';
    recentColors.forEach(function (hex) {
        const sw = document.createElement('div');
        sw.className = 'color-swatch';
        sw.style.background = hex;
        sw.addEventListener('click', function () {
            const hsl = hexToHsl(hex);
            currentHue = hsl.h;
            currentSat = hsl.s;
            currentLight = hsl.l;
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
            currentHue = hsl.h;
            currentSat = hsl.s;
            currentLight = hsl.l;
            updateColorFromHSL();
        });
        colorPresetsEl.appendChild(sw);
    });
}

// Обработчики picker'а
let isDraggingSatLight = false;
let isDraggingHue = false;

function handleSatLightMove(e) {
    const rect = satLightEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    currentSat = Math.round(x * 100);
    currentLight = Math.round((1 - y) * 100);
    updateColorFromHSL();
}

satLightEl.addEventListener('mousedown', function (e) {
    isDraggingSatLight = true;
    handleSatLightMove(e);
});

hueSliderEl.addEventListener('mousedown', function (e) {
    isDraggingHue = true;
    const rect = hueSliderEl.getBoundingClientRect();
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    currentHue = Math.round(y * 360);
    updateColorFromHSL();
});

document.addEventListener('mousemove', function (e) {
    if (isDraggingSatLight) handleSatLightMove(e);
    if (isDraggingHue) {
        const rect = hueSliderEl.getBoundingClientRect();
        const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        currentHue = Math.round(y * 360);
        updateColorFromHSL();
    }
});

document.addEventListener('mouseup', function () {
    if (isDraggingSatLight || isDraggingHue) {
        isDraggingSatLight = false;
        isDraggingHue = false;
        addRecentColor(currentColor);
    }
});

// HEX input
colorHexInput.addEventListener('change', function () {
    let hex = colorHexInput.value.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
        const hsl = hexToHsl(hex);
        currentHue = hsl.h;
        currentSat = hsl.s;
        currentLight = hsl.l;
        addRecentColor(hex);
        updateColorFromHSL();
    }
});

// Инициализация
updateColorFromHSL();
renderPresets();
renderRecentColors();

// === СЛОИ UI ===
function renderLayersUI() {
    const list = document.getElementById('layersList');
    list.innerHTML = '';
    for (let i = layers.length - 1; i >= 0; i--) {
        const layer = layers[i];
        const item = document.createElement('div');
        item.className = 'layer-item' + (layer.id === activeLayerId ? ' active' : '') + (!layer.visible ? ' hidden' : '');
        item.innerHTML = '<span class="layer-name">' + layer.name + '</span>' +
            '<svg class="layer-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
        item.addEventListener('click', function (ev) {
            if (ev.target.closest('.layer-eye')) {
                layer.visible = !layer.visible;
                renderAll();
                saveHistory();
            } else {
                activeLayerId = layer.id;
                renderLayersUI();
            }
        });
        list.appendChild(item);
    }
}

document.getElementById('addLayerBtn').addEventListener('click', function () {
    layers.push({ id: nextLayerId++, name: 'Слой ' + layers.length, visible: true, lines: [] });
    activeLayerId = nextLayerId - 1;
    renderAll();
    saveHistory();
    showToast('Слой добавлен');
});

document.getElementById('duplicateLayerBtn').addEventListener('click', function () {
    const activeLayer = layers.find(function (l) { return l.id === activeLayerId; });
    if (!activeLayer) return;
    
    // Клонируем слой
    const clonedLayer = {
        id: nextLayerId++,
        name: activeLayer.name + ' (копия)',
        visible: true,
        lines: JSON.parse(JSON.stringify(activeLayer.lines)),
    };
    
    // Вставляем после активного
    const idx = layers.findIndex(function (l) { return l.id === activeLayerId; });
    layers.splice(idx + 1, 0, clonedLayer);
    activeLayerId = clonedLayer.id;
    
    renderAll();
    saveHistory();
    showToast('Слой дублирован');
});

document.getElementById('mergeDownBtn').addEventListener('click', function () {
    const idx = layers.findIndex(function (l) { return l.id === activeLayerId; });
    if (idx <= 0) {
        showToast('Нет слоя ниже для объединения');
        return;
    }
    
    const activeLayer = layers[idx];
    const belowLayer = layers[idx - 1];
    
    // Переносим все линии из активного в нижний
    belowLayer.lines = belowLayer.lines.concat(activeLayer.lines);
    
    // Удаляем активный слой
    layers.splice(idx, 1);
    activeLayerId = belowLayer.id;
    
    renderAll();
    saveHistory();
    showToast('Слои объединены');
});

document.getElementById('mergeAllBtn').addEventListener('click', function () {
    if (layers.length <= 1) {
        showToast('Только один слой');
        return;
    }
    
    // Собираем все линии из всех слоёв
    const allLines = [];
    layers.forEach(function (layer) {
        allLines.push.apply(allLines, layer.lines);
    });
    
    // Оставляем только первый слой со всеми линиями
    layers = [{
        id: layers[0].id,
        name: 'Объединённый',
        visible: true,
        lines: allLines,
    }];
    activeLayerId = layers[0].id;
    
    renderAll();
    saveHistory();
    showToast('Все слои объединены');
});

document.getElementById('layerUpBtn').addEventListener('click', function () {
    const idx = layers.findIndex(function (l) { return l.id === activeLayerId; });
    if (idx < layers.length - 1) {
        const tmp = layers[idx]; layers[idx] = layers[idx + 1]; layers[idx + 1] = tmp;
        renderAll(); saveHistory();
    }
});

document.getElementById('layerDownBtn').addEventListener('click', function () {
    const idx = layers.findIndex(function (l) { return l.id === activeLayerId; });
    if (idx > 0) {
        const tmp = layers[idx]; layers[idx] = layers[idx - 1]; layers[idx - 1] = tmp;
        renderAll(); saveHistory();
    }
});

document.getElementById('removeLayerBtn').addEventListener('click', function () {
    if (layers.length <= 1) { showToast('Нельзя удалить последний слой'); return; }
    layers = layers.filter(function (l) { return l.id !== activeLayerId; });
    activeLayerId = layers[layers.length - 1].id;
    renderAll();
    saveHistory();
    showToast('Слой удалён');
});

// === НАВИГАЦИЯ: РАСКРЫТИЕ ПАНЕЛИ ===
document.getElementById('backToOverviewBtn').addEventListener('click', function () {
    editingPanelIndex = -1;
    renderAll();
    showToast('Раскадровка');
});

function openPanel(index) {
    editingPanelIndex = index;
    renderAll();
    showToast('Редактирование панели ' + (index + 1));
}

// Обновим обработчик клика по thumbnail
document.getElementById('pagesBar').addEventListener('click', function (e) {
    const thumb = e.target.closest('.page-thumb');
    if (!thumb) return;
    const idx = parseInt(thumb.dataset.page, 10) - 1;
    if (idx >= 0 && idx < panelStates.length) {
        openPanel(idx);
    }
});

// === ИСТОРИЯ ===
function saveHistory() {
    historyStep++;
    history = history.slice(0, historyStep);
    history.push({
        panels: clonePanelStates(),
        layers: cloneLayers(),
    });
    if (history.length > MAX_HISTORY) { history.shift(); historyStep--; }
    updateUndoRedoButtons();
    updateHistoryCounter();
}

function restoreFromHistory() {
    const state = history[historyStep];
    panelStates = JSON.parse(JSON.stringify(state.panels));
    layers = JSON.parse(JSON.stringify(state.layers));
    renderAll();
    updateUndoRedoButtons();
    updateHistoryCounter();
}

function undo() {
    if (historyStep > 0) { historyStep--; restoreFromHistory(); showToast('Отменено'); }
}
function redo() {
    if (historyStep < history.length - 1) { historyStep++; restoreFromHistory(); showToast('Повторено'); }
}

function updateUndoRedoButtons() {
    document.getElementById('undoBtn').disabled = historyStep <= 0;
    document.getElementById('redoBtn').disabled = historyStep >= history.length - 1;
}
function updateHistoryCounter() {
    document.getElementById('historyCounter').textContent =
        'Шаг ' + (historyStep + 1) + ' из ' + history.length;
}

document.getElementById('undoBtn').addEventListener('click', undo);
document.getElementById('redoBtn').addEventListener('click', redo);

document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) { e.preventDefault(); redo(); }
    if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedPanelIndex >= 0 && editingPanelIndex < 0) {
            panelStates.splice(selectedPanelIndex, 1);
            selectedPanelIndex = -1;
            renderAll(); saveHistory(); showToast('Панель удалена');
        }
    }
    if (e.key === 'Escape' && editingPanelIndex >= 0) {
        editingPanelIndex = -1; renderAll(); showToast('Раскадровка');
    }
});

document.getElementById('clearBtn').addEventListener('click', function () {
    if (confirm('Очистить весь холст?')) {
        panelStates = []; selectedPanelIndex = -1; editingPanelIndex = -1;
        layers.forEach(function (l) { l.lines = []; });
        renderAll(); saveHistory(); showToast('Холст очищен');
    }
});

// === ШАБЛОНЫ ===
function applyTemplate(coords) {
    panelStates = [];
    editingPanelIndex = -1;
    coords.forEach(function (c) {
        panelStates.push(makePanelState(c[0], c[1], c[2], c[3], currentColor));
    });
    renderAll(); saveHistory();
}

document.getElementById('template1Btn').addEventListener('click', function () {
    applyTemplate([[50, 50, CANVAS_W - 100, CANVAS_H - 100]]);
    showToast('Шаблон: одна панель');
});
document.getElementById('template2Btn').addEventListener('click', function () {
    const w = (CANVAS_W - 150) / 2;
    applyTemplate([
        [50, 50, w, CANVAS_H - 100],
        [CANVAS_W / 2 + 50, 50, w, CANVAS_H - 100],
    ]);
    showToast('Шаблон: две панели');
});
document.getElementById('template4Btn').addEventListener('click', function () {
    const w = (CANVAS_W - 150) / 2, h = (CANVAS_H - 150) / 2;
    applyTemplate([
        [50, 50, w, h],
        [CANVAS_W / 2 + 50, 50, w, h],
        [50, CANVAS_H / 2 + 50, w, h],
        [CANVAS_W / 2 + 50, CANVAS_H / 2 + 50, w, h],
    ]);
    showToast('Шаблон: сетка 2x2');
});
document.getElementById('template9Btn').addEventListener('click', function () {
    const w = (CANVAS_W - 200) / 3, h = (CANVAS_H - 200) / 3;
    const coords = [];
    for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++)
            coords.push([50 + c * (w + 25), 50 + r * (h + 25), w, h]);
    applyTemplate(coords);
    showToast('Шаблон: сетка 3x3');
});

// === TOAST ===
function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () { toast.classList.add('show'); }, 10);
    setTimeout(function () {
        toast.classList.remove('show');
        setTimeout(function () { toast.remove(); }, 300);
    }, 1500);
}

// === СОХРАНЕНИЕ ===
document.getElementById('saveBtn').addEventListener('click', function () {
    const dataURL = stage.toDataURL({ pixelRatio: 2 });
    const img = new Image();
    img.onload = function () {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = img.width; tempCanvas.height = img.height;
        const ctx = tempCanvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const wmH = 50, wmY = img.height - wmH;
        ctx.fillStyle = 'rgba(10, 13, 24, 0.85)';
        ctx.fillRect(0, wmY, img.width, wmH);
        ctx.fillStyle = '#feca57';
        ctx.font = 'bold 22px -apple-system, sans-serif';
        ctx.fillText('Создано в Suver Pro', 20, wmY + 32);
        ctx.fillStyle = '#ffffff';
        ctx.font = '20px -apple-system, sans-serif';
        ctx.fillText('suver.pro', img.width - 110, wmY + 32);
        const link = document.createElement('a');
        link.download = (document.getElementById('projectName').value || 'comic') + '.png';
        link.href = tempCanvas.toDataURL('image/png');
        link.click();
        showToast('Сохранено');
    };
    img.src = dataURL;
});

document.getElementById('shareBtn').addEventListener('click', function () {
    alert('Скоро: публикация в ВК и ТГ в один клик!\n\nА пока — сохрани PNG и поделись вручную.');
});

let pageCount = 1;
document.getElementById('addPageBtn').addEventListener('click', function () {
    pageCount++;
    const thumb = document.createElement('div');
    thumb.className = 'page-thumb';
    thumb.dataset.page = pageCount;
    thumb.innerHTML = '<span>Стр ' + pageCount + '</span><span class="page-num">' + pageCount + '</span>';
    document.getElementById('addPageBtn').before(thumb);
    document.getElementById('totalPages').textContent = pageCount;
    showToast('Добавлена страница ' + pageCount);
});

function updateProperties() {
    const toolNames = { brush: 'Кисть', eraser: 'Ластик', panel: 'Панель', text: 'Текст' };
    document.getElementById('currentTool').textContent = toolNames[currentTool] || currentTool;
    // document.getElementById('currentColor').textContent = currentColor;
    document.getElementById('currentThickness').textContent = currentThickness;
}

saveHistory();
renderAll();
console.log('Suver Pro Editor v2.0 loaded — layers + panel zoom');