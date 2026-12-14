// Динамические размеры холста — заполняют весь экран
let CANVAS_W = window.innerWidth - 350; // минус ширина панелей (72px + 240px + отступы)
let CANVAS_H = window.innerHeight - 120; // минус высота topbar и pages-bar

function updateCanvasSize() {
    CANVAS_W = window.innerWidth - 350;
    CANVAS_H = window.innerHeight - 120;
    
    // Минимальные размеры, чтобы холст не схлопнулся
    CANVAS_W = Math.max(800, CANVAS_W);
    CANVAS_H = Math.max(600, CANVAS_H);
    
    stage.width(CANVAS_W);
    stage.height(CANVAS_H);
    bgRect.width(CANVAS_W);
    bgRect.height(CANVAS_H);
    stage.batchDraw();
    
    console.log(`🐧 Холст: ${CANVAS_W}x${CANVAS_H}`);
}

// Следим за изменением размера окна
window.addEventListener('resize', updateCanvasSize);

const MAX_HISTORY = 50;
const STORAGE_KEY = 'suverpro_project';
const STORAGE_VERSION = 1;

let currentTool = 'brush';
let currentColor = '#000000';
let currentThickness = 2;
let brushThickness = 2;
let eraserThickness = 10;
let panelThickness = 3;
let isDrawing = false;
let currentLine = null;
let activePanel = null;
let history = [];
let historyStep = -1;
let panelStates = [];
let selectedPanelIndex = -1;
let editingPanelIndex = -1;

// DOM-элементы (объявляем заранее, чтобы не было TDZ)
let thicknessInput = null;
let thicknessVal = null;

let layers = [{
    id: 1,
    name: 'Слой 1',
    visible: true,
    lines: [] // все линии в глобальных координатах
}];
let activeLayerId = 1;
let nextLayerId = 2;
let nextLayerNum = 2;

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

// === УТИЛИТЫ ===
function makePanelState(x, y, w, h, color) {
    return { x, y, w, h, color };
}

function makeLineState(points, stroke, strokeWidth, panelIndex) {
    return { points, stroke, strokeWidth, panelIndex: panelIndex !== undefined ? panelIndex : null };
}

function cloneState() {
    return {
        panels: JSON.parse(JSON.stringify(panelStates)),
        layers: JSON.parse(JSON.stringify(layers)),
        activeLayerId: activeLayerId,
    };
}

// === LOCALSTORAGE ===
function saveToLocalStorage() {
    try {
        const data = {
            brushThickness: brushThickness,
            eraserThickness: eraserThickness,
            panelThickness: panelThickness,
            version: STORAGE_VERSION,
            panels: panelStates,
            layers: layers,
            activeLayerId: activeLayerId,
            projectName: document.getElementById('projectName').value,
            currentColor: currentColor,
            currentThickness: currentThickness,
            recentColors: recentColors,
            currentHue: currentHue,
            currentSat: currentSat,
            currentLight: currentLight,
            savedAt: new Date().toISOString(),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        console.log('Автосохранение:', new Date().toLocaleTimeString());
    } catch (e) {
        console.warn('Не удалось сохранить в localStorage:', e);
    }
}

function loadFromLocalStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        
        const data = JSON.parse(raw);
        if (!data || data.version !== STORAGE_VERSION) return false;
        
        // Восстанавливаем данные
        panelStates = data.panels || [];
        layers = data.layers || [{ id: 1, name: 'Слой 1', visible: true, lines: [] }];
        activeLayerId = data.activeLayerId || 1;
        nextLayerId = Math.max.apply(null, layers.map(function (l) { return l.id; })) + 1;
        nextLayerNum = layers.length + 1;
        
        // Восстанавливаем настройки
        if (data.projectName) {
            document.getElementById('projectName').value = data.projectName;
        }
        if (data.currentColor) {
            currentColor = data.currentColor;
            const hsl = hexToHsl(data.currentColor);
            currentHue = hsl.h;
            currentSat = hsl.s;
            currentLight = hsl.l;
            updateColorFromHSL();
        }
        if (data.currentThickness) {
            currentThickness = data.currentThickness;
            thicknessVal.textContent = currentThickness;
            if (thicknessInput) thicknessInput.value = currentThickness;
        }
        if (data.brushThickness !== undefined) brushThickness = data.brushThickness;
        if (data.eraserThickness !== undefined) eraserThickness = data.eraserThickness;
        if (data.panelThickness !== undefined) panelThickness = data.panelThickness;
        if (data.recentColors) {
            recentColors = data.recentColors;
            renderRecentColors();
        }
        
        return true;
    } catch (e) {
        console.warn('Не удалось загрузить из localStorage:', e);
        return false;
    }
}

function clearLocalStorage() {
    localStorage.removeItem(STORAGE_KEY);
    showToast('Проект сброшен');
}

// === КООРДИНАТЫ С УЧЁТОМ ЗУМА ===
function getCanvasCoords() {
    const pos = stage.getPointerPosition();
    if (!pos) return { x: 0, y: 0 };
    const scale = stage.scale();
    const stagePos = stage.position();
    return {
        x: (pos.x - stagePos.x) / scale.x,
        y: (pos.y - stagePos.y) / scale.y
    };
}

function findPanelAt(x, y) {
    for (let i = panelStates.length - 1; i >= 0; i--) {
        const p = panelStates[i];
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
            return { index: i, state: p };
        }
    }
    return null;
}

// === РЕНДЕР ===
function renderAll() {
    panelLayer.destroyChildren();
    drawingLayer.destroyChildren();

    if (editingPanelIndex >= 0) {
        renderEditingMode();
    } else {
        renderOverviewMode();
    }

    panelLayer.draw();
    drawingLayer.draw();
    renderLayersUI();
    updateBackButton();
}

function renderOverviewMode() {
    // Рисуем панели
    panelStates.forEach(function (state, pIdx) {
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
    });

    // Рисуем линии по слоям
    layers.forEach(function (layer) {
        if (!layer.visible) return;
        
        layer.lines.forEach(function (ln) {
            if (ln.panelIndex !== null && ln.panelIndex >= 0 && ln.panelIndex < panelStates.length) {
                // Линия внутри панели — рисуем с clip
                const panel = panelStates[ln.panelIndex];
                const lineGroup = new Konva.Group({
                    clipFunc: function (ctx) {
                        ctx.beginPath();
                        ctx.rect(panel.x, panel.y, panel.w, panel.h);
                    },
                });
                lineGroup.add(new Konva.Line({
                    points: ln.points,
                    stroke: ln.stroke,
                    strokeWidth: ln.strokeWidth,
                    lineCap: 'round',
                    lineJoin: 'round',
                }));
                drawingLayer.add(lineGroup);
            } else {
                // Свободная линия
                drawingLayer.add(new Konva.Line({
                    points: ln.points,
                    stroke: ln.stroke,
                    strokeWidth: ln.strokeWidth,
                    lineCap: 'round',
                    lineJoin: 'round',
                }));
            }
        });
    });
}

function renderEditingMode() {
    const p = panelStates[editingPanelIndex];
    if (!p) { editingPanelIndex = -1; renderAll(); return; }

    const padding = 60;
    const scale = Math.min((CANVAS_W - padding * 2) / p.w, (CANVAS_H - padding * 2) / p.h);
    const offsetX = (CANVAS_W - p.w * scale) / 2;
    const offsetY = (CANVAS_H - p.h * scale) / 2;

    const group = new Konva.Group({
        x: offsetX, y: offsetY,
        scaleX: scale, scaleY: scale,
    });
    const fillRect = new Konva.Rect({ width: p.w, height: p.h, fill: '#ffffff' });
    const borderRect = new Konva.Rect({
        width: p.w, height: p.h,
        stroke: p.color, strokeWidth: 4 / scale,
        fill: 'transparent',
    });
    group.add(fillRect);
    group.add(borderRect);
    panelLayer.add(group);

    layers.forEach(function (layer) {
        if (!layer.visible) return;
        const lineGroup = new Konva.Group({
            x: offsetX, y: offsetY,
            scaleX: scale, scaleY: scale,
            clipFunc: function (ctx) {
                ctx.beginPath();
                ctx.rect(0, 0, p.w, p.h);
            },
        });
        layer.lines.forEach(function (ln) {
            if (ln.panelIndex === editingPanelIndex) {
                // Конвертируем глобальные координаты в локальные для режима редактирования
                const localPoints = [];
                for (let i = 0; i < ln.points.length; i += 2) {
                    localPoints.push(ln.points[i] - p.x);
                    localPoints.push(ln.points[i + 1] - p.y);
                }
                lineGroup.add(new Konva.Line({
                    points: localPoints,
                    stroke: ln.stroke,
                    strokeWidth: ln.strokeWidth,
                    lineCap: 'round',
                    lineJoin: 'round',
                }));
            }
        });
        drawingLayer.add(lineGroup);
    });
}

function updateBackButton() {
    document.getElementById('backToOverviewBtn').style.display =
        editingPanelIndex >= 0 ? 'flex' : 'none';
}

// === РИСОВАНИЕ ===
stage.on('mousedown touchstart', function (e) {
    if (currentTool !== 'brush' && currentTool !== 'eraser') return;
    if (e.evt.button === 1) return;
    
    const pos = getCanvasCoords();
    const panel = findPanelAt(pos.x, pos.y);
    
    isDrawing = true;
    activePanel = panel;
    
    const stroke = currentTool === 'eraser' ? '#ffffff' : currentColor;
    
    currentLine = new Konva.Line({
        stroke: stroke,
        strokeWidth: currentThickness,
        lineCap: 'round',
        lineJoin: 'round',
        points: [pos.x, pos.y],
    });
    drawingLayer.add(currentLine);
    drawingLayer.draw();
});

stage.on('mousemove touchmove', function (e) {
    if (!isDrawing || !currentLine) return;
    
    const pos = getCanvasCoords();
    currentLine.points(currentLine.points().concat([pos.x, pos.y]));
    drawingLayer.batchDraw();
});

stage.on('mouseup touchend', function (e) {
    if (!isDrawing || !currentLine) return;
    const pos = getCanvasCoords();
    
    isDrawing = false;
    
    const lineState = makeLineState(
        currentLine.points(),
        currentLine.stroke(),
        currentLine.strokeWidth(),
        activePanel ? activePanel.index : null
    );
    
    const layer = layers.find(function (l) { return l.id === activeLayerId; });
    if (layer) layer.lines.push(lineState);
    
    currentLine.destroy();
    currentLine = null;
    activePanel = null;
    
    saveHistory();
    renderAll();
});

// === ПАНЕЛИ ===
let isDraggingPanel = false, dragPanelIndex = -1, dragOffsetX = 0, dragOffsetY = 0;
let isResizingPanel = false, resizePanelIndex = -1;
let resizeStartX = 0, resizeStartY = 0, resizeStartW = 0, resizeStartH = 0;
let isCreatingPanel = false, createStart = null, createPreview = null;

stage.on('mousedown touchstart', function (e) {
    if (editingPanelIndex >= 0) return;
    if (currentTool !== 'panel') return;
    if (e.evt.button === 1) return; // Игнорируем среднюю кнопку

    const pos = getCanvasCoords();
    const panel = findPanelAt(pos.x, pos.y);

    if (panel && selectedPanelIndex === panel.index) {
        const p = panelStates[selectedPanelIndex];
        if (Math.abs(pos.x - (p.x + p.w)) < 20 && Math.abs(pos.y - (p.y + p.h)) < 20) {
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
    if (currentTool !== 'panel') return;
    if (e.evt.button === 1) return; // Игнорируем среднюю кнопку

    if (isDraggingPanel && dragPanelIndex >= 0) {
        const pos = getCanvasCoords();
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
        const w = pos.x - createStart.x, h = pos.y - createStart.y;
        createPreview.width(Math.abs(w));
        createPreview.height(Math.abs(h));
        createPreview.x(w < 0 ? pos.x : createStart.x);
        createPreview.y(h < 0 ? pos.y : createStart.y);
        panelLayer.draw();
    }
});

stage.on('mouseup touchend', function (e) {
    if (editingPanelIndex >= 0) return;
    if (currentTool !== 'panel') return;
    if (e.evt.button === 1) return; // Игнорируем среднюю кнопку

    const pos = getCanvasCoords();

    if (isDraggingPanel) { isDraggingPanel = false; dragPanelIndex = -1; saveHistory(); return; }
    if (isResizingPanel) { isResizingPanel = false; resizePanelIndex = -1; saveHistory(); return; }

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

// === ЗУМ И ПАНОРАМИРОВАНИЕ ===
let currentZoom = 1;
let isPanning = false;
let panStart = { x: 0, y: 0 };
let stageStart = { x: 0, y: 0 };

// Зум колёсиком (Ctrl + Wheel)
stage.on('wheel', function (e) {
    if (!e.evt.ctrlKey) return;
    e.evt.preventDefault();
    
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    const mousePointTo = {
        x: (pointer.x - stage.x()) / oldScale,
        y: (pointer.y - stage.y()) / oldScale,
    };
    
    const delta = e.evt.deltaY > 0 ? -0.1 : 0.1;
    let newScale = oldScale + delta;
    newScale = Math.max(0.1, Math.min(newScale, 5)); // Ограничение от 10% до 500%
    
    stage.scale({ x: newScale, y: newScale });
    const newPos = {
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
    };
    stage.position(newPos);
    stage.batchDraw();
    
    currentZoom = newScale;
    updateZoomUI();
});

// Панорамирование (Средняя кнопка мыши)
stage.on('mousedown', function (e) {
    if (e.evt.button === 1) {
        isPanning = true;
        panStart = { x: e.evt.clientX, y: e.evt.clientY };
        stageStart = { x: stage.x(), y: stage.y() };
        stage.container().style.cursor = 'grabbing';
        e.evt.preventDefault();
    }
});

stage.on('mousemove', function (e) {
    if (!isPanning) return;
    const dx = e.evt.clientX - panStart.x;
    const dy = e.evt.clientY - panStart.y;
    stage.position({
        x: stageStart.x + dx,
        y: stageStart.y + dy,
    });
    stage.batchDraw();
});

stage.on('mouseup', function (e) {
    if (e.evt.button === 1 && isPanning) {
        isPanning = false;
        stage.container().style.cursor = currentTool === 'panel' ? 'crosshair' : 'default';
    }
});

// Кнопки зума
function applyZoom(newScale) {
    newScale = Math.max(0.1, Math.min(newScale, 5));
    const center = { x: CANVAS_W / 2, y: CANVAS_H / 2 };
    const mousePointTo = {
        x: (center.x - stage.x()) / stage.scaleX(),
        y: (center.y - stage.y()) / stage.scaleY(),
    };
    stage.scale({ x: newScale, y: newScale });
    const newPos = {
        x: center.x - mousePointTo.x * newScale,
        y: center.y - mousePointTo.y * newScale,
    };
    stage.position(newPos);
    stage.batchDraw();
    currentZoom = newScale;
    updateZoomUI();
}

function updateZoomUI() {
    const el = document.getElementById('zoomLevelText');
    if (el) el.textContent = Math.round(currentZoom * 100) + '%';
}

document.getElementById('zoomInBtn').addEventListener('click', function () { applyZoom(currentZoom + 0.2); });
document.getElementById('zoomOutBtn').addEventListener('click', function () { applyZoom(currentZoom - 0.2); });
document.getElementById('zoomResetBtn').addEventListener('click', function () { 
    stage.position({ x: 0, y: 0 });
    applyZoom(1); 
});

// === ИНСТРУМЕНТЫ ===
document.querySelectorAll('.tool-btn[data-tool]').forEach(function (btn) {
    btn.addEventListener('click', function () {
        document.querySelectorAll('.tool-btn[data-tool]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
        selectedPanelIndex = -1;
        updateProperties();
        updateCursor();
        renderAll();
    });
});

function updateCursor() {
    stage.container().style.cursor = currentTool === 'panel' ? 'crosshair' : 'default';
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
let currentHue = 0, currentSat = 0, currentLight = 0;
let recentColors = [];
const MAX_RECENT = 8;

function hslToHex(h, s, l) {
    s /= 100; l /= 100;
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

function updateColorFromHSL() {
    const hex = hslToHex(currentHue, currentSat, currentLight);
    currentColor = hex;
    colorCurrentSwatch.style.background = hex;
    colorHexInput.value = hex;
    satLightEl.style.background = 'hsl(' + currentHue + ', 100%, 50%)';
    satLightCursor.style.left = currentSat + '%';
    satLightCursor.style.top = (100 - currentLight) + '%';
    hueCursor.style.top = ((currentHue / 360) * 100) + '%';
    updateProperties();
}

function addRecentColor(hex) {
    recentColors = recentColors.filter(function (c) { return c !== hex; });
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
            currentHue = hsl.h; currentSat = hsl.s; currentLight = hsl.l;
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
            currentHue = hsl.h; currentSat = hsl.s; currentLight = hsl.l;
            updateColorFromHSL();
        });
        colorPresetsEl.appendChild(sw);
    });
}

let isDraggingSatLight = false, isDraggingHue = false;

function handleSatLightMove(e) {
    const rect = satLightEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    currentSat = Math.round(x * 100);
    currentLight = Math.round((1 - y) * 100);
    updateColorFromHSL();
}

satLightEl.addEventListener('mousedown', function (e) { isDraggingSatLight = true; handleSatLightMove(e); });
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
        isDraggingSatLight = false; isDraggingHue = false;
        addRecentColor(currentColor);
    }
});

colorHexInput.addEventListener('change', function () {
    let hex = colorHexInput.value.trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
        const hsl = hexToHsl(hex);
        currentHue = hsl.h; currentSat = hsl.s; currentLight = hsl.l;
        addRecentColor(hex);
        updateColorFromHSL();
    }
});

updateColorFromHSL();
renderPresets();
renderRecentColors();

// === ТОЛЩИНА ===
thicknessInput = document.getElementById('thicknessInput');
thicknessVal = document.getElementById('thicknessVal');

thicknessInput.addEventListener('input', function (e) {
    currentThickness = parseInt(e.target.value, 10);
    thicknessVal.textContent = currentThickness;
    
    // Сохраняем толщину для текущего инструмента
    if (currentTool === 'brush') brushThickness = currentThickness;
    else if (currentTool === 'eraser') eraserThickness = currentThickness;
    else if (currentTool === 'panel') panelThickness = currentThickness;
});


// === СЛОИ ===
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

        item.addEventListener('dblclick', function (ev) {
            ev.stopPropagation();
            const nameSpan = item.querySelector('.layer-name');
            const input = document.createElement('input');
            input.className = 'layer-name-input';
            input.value = layer.name;
            nameSpan.replaceWith(input);
            input.focus();
            input.select();
            
            function finish() {
                const newName = input.value.trim() || layer.name;
                layer.name = newName;
                renderLayersUI();
            }
            input.addEventListener('blur', finish);
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') { input.blur(); }
                if (e.key === 'Escape') { input.value = layer.name; input.blur(); }
            });
        });

        list.appendChild(item);
    }
}

document.getElementById('addLayerBtn').addEventListener('click', function () {
    layers.push({
        id: nextLayerId,
        name: 'Слой ' + nextLayerNum,
        visible: true,
        lines: []
    });
    activeLayerId = nextLayerId;
    nextLayerId++;
    nextLayerNum++;
    renderAll();
    saveHistory();
    showToast('Слой добавлен');
});

document.getElementById('duplicateLayerBtn').addEventListener('click', function () {
    const activeLayer = layers.find(function (l) { return l.id === activeLayerId; });
    if (!activeLayer) return;
    
    const clonedLayer = {
        id: nextLayerId,
        name: activeLayer.name + ' (копия)',
        visible: true,
        lines: JSON.parse(JSON.stringify(activeLayer.lines)),
    };
    nextLayerId++;
    
    const idx = layers.findIndex(function (l) { return l.id === activeLayerId; });
    layers.splice(idx + 1, 0, clonedLayer);
    activeLayerId = clonedLayer.id;
    
    renderAll();
    saveHistory();
    showToast('Слой дублирован');
});

document.getElementById('mergeDownBtn').addEventListener('click', function () {
    const idx = layers.findIndex(function (l) { return l.id === activeLayerId; });
    if (idx <= 0) { showToast('Нет слоя ниже'); return; }
    
    const activeLayer = layers[idx];
    const belowLayer = layers[idx - 1];
    
    belowLayer.lines = belowLayer.lines.concat(activeLayer.lines);
    layers.splice(idx, 1);
    activeLayerId = belowLayer.id;
    renderAll();
    saveHistory();
    showToast('Слои объединены');
});

document.getElementById('mergeAllBtn').addEventListener('click', function () {
    if (layers.length <= 1) { showToast('Только один слой'); return; }
    
    const firstLayer = layers[0];
    const allLines = [];
    layers.forEach(function (layer) {
        allLines.push.apply(allLines, layer.lines);
    });
    
    firstLayer.lines = allLines;
    firstLayer.name = 'Объединённый';
    
    layers = [firstLayer];
    activeLayerId = firstLayer.id;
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

// === НАВИГАЦИЯ ===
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

document.getElementById('pagesBar').addEventListener('click', function (e) {
    const thumb = e.target.closest('.page-thumb');
    if (!thumb) return;
    const idx = parseInt(thumb.dataset.page, 10) - 1;
    if (idx >= 0 && idx < panelStates.length) openPanel(idx);
});

// === ИСТОРИЯ ===
function saveHistory() {
    historyStep++;
    history = history.slice(0, historyStep);
    history.push(cloneState());
    if (history.length > MAX_HISTORY) { history.shift(); historyStep--; }
    updateUndoRedoButtons();
    saveToLocalStorage(); // ← добавили автосохранение
}

function restoreFromHistory() {
    const state = history[historyStep];
    panelStates = JSON.parse(JSON.stringify(state.panels));
    layers = JSON.parse(JSON.stringify(state.layers));
    activeLayerId = state.activeLayerId;
    renderAll();
    updateUndoRedoButtons();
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
        panelStates = [];
        selectedPanelIndex = -1;
        editingPanelIndex = -1;
        layers.forEach(function (l) { l.lines = []; });
        renderAll(); saveHistory(); showToast('Холст очищен');
    }
});

document.getElementById('newProjectBtn').addEventListener('click', function () {
    if (confirm('Создать новый проект? Текущий проект будет удалён.')) {
        clearLocalStorage();
        panelStates = [];
        selectedPanelIndex = -1;
        editingPanelIndex = -1;
        layers = [{ id: 1, name: 'Слой 1', visible: true, lines: [] }];
        activeLayerId = 1;
        nextLayerId = 2;
        nextLayerNum = 2;
        brushThickness = 4;
        eraserThickness = 10;
        panelThickness = 3;
        currentThickness = brushThickness;
        history = [];
        historyStep = -1;
        document.getElementById('projectName').value = 'Мой комикс';
        saveHistory();
        renderAll();
        showToast('Новый проект создан');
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
    applyTemplate([[50, 50, w, CANVAS_H - 100], [CANVAS_W / 2 + 50, 50, w, CANVAS_H - 100]]);
    showToast('Шаблон: две панели');
});
document.getElementById('template4Btn').addEventListener('click', function () {
    const w = (CANVAS_W - 150) / 2, h = (CANVAS_H - 150) / 2;
    applyTemplate([[50, 50, w, h], [CANVAS_W/2+50, 50, w, h], [50, CANVAS_H/2+50, w, h], [CANVAS_W/2+50, CANVAS_H/2+50, w, h]]);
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

// === ШЕРИНГ ===
async function generateShareImage() {
    const dataURL = stage.toDataURL({ pixelRatio: 2 });
    const img = new Image();
    img.onload = function () {
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = img.width;
        tempCanvas.height = img.height;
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
        
        return tempCanvas.toDataURL('image/png');
    };
    img.src = dataURL;
    return new Promise(resolve => { img.onload = () => resolve(tempCanvas.toDataURL('image/png')); });
}

document.getElementById('shareVkBtn').addEventListener('click', async function () {
    const projectName = document.getElementById('projectName').value || 'Мой комикс';
    const shareUrl = 'https://suver.pro';
    const shareText = `${projectName} — комикс, созданный в Suver Pro`;
    
    // Сохраняем PNG
    document.getElementById('saveBtn').click();
    
    // Открываем ВК
    const vkUrl = `https://vk.com/share.php?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(shareText)}&description=${encodeURIComponent('Студия комиксов в твоём браузере')}`;
    window.open(vkUrl, '_blank', 'width=600,height=400');
    
    showToast('PNG сохранён! Прикрепи его в ВК');
});

document.getElementById('shareTgBtn').addEventListener('click', async function () {
    const projectName = document.getElementById('projectName').value || 'Мой комикс';
    const shareUrl = 'https://suver.pro';
    const shareText = `${projectName} — комикс, созданный в Suver Pro`;
    
    // Сохраняем PNG
    document.getElementById('saveBtn').click();
    
    // Открываем ТГ
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`;
    window.open(tgUrl, '_blank', 'width=600,height=400');
    
    showToast('PNG сохранён! Прикрепи его в ТГ');
});

document.getElementById('shareNativeBtn').addEventListener('click', async function () {
    const projectName = document.getElementById('projectName').value || 'Мой комикс';
    
    try {
        const dataURL = stage.toDataURL({ pixelRatio: 2 });
        const blob = await (await fetch(dataURL)).blob();
        const file = new File([blob], `${projectName}.png`, { type: 'image/png' });
        
        if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
                files: [file],
                title: projectName,
                text: 'Комикс, созданный в Suver Pro',
            });
            showToast('Меню публикации открыто!');
        } else {
            // Фоллбэк для десктопа
            document.getElementById('saveBtn').click();
            showToast('Файл сохранён. На ПК прикрепи его в ВК/ТГ вручную');
        }
    } catch (e) {
        console.warn('Web Share API error:', e);
        document.getElementById('saveBtn').click();
        showToast('Файл сохранён. На ПК прикрепи его в ВК/ТГ вручную');
    }
});

let pageCount = 1;
document.getElementById('addPageBtn').addEventListener('click', function () {
    pageCount++;
    const thumb = document.createElement('div');
    thumb.className = 'page-thumb';
    thumb.dataset.page = pageCount;
    thumb.innerHTML = '<span>Стр ' + pageCount + '</span><span class="page-num">' + pageCount + '</span>';
    document.getElementById('addPageBtn').before(thumb);
    showToast('Добавлена страница ' + pageCount);
});

function updateProperties() {
    const toolNames = { brush: 'Кисть', eraser: 'Ластик', panel: 'Панель', text: 'Текст' };
    const toolEl = document.getElementById('currentTool');
    const thicknessEl = document.getElementById('currentThickness');
    
    if (toolEl) toolEl.textContent = toolNames[currentTool] || currentTool;
    
    // Подставляем толщину текущего инструмента
    if (currentTool === 'brush') currentThickness = brushThickness;
    else if (currentTool === 'eraser') currentThickness = eraserThickness;
    else if (currentTool === 'panel') currentThickness = panelThickness;
    
    if (thicknessEl) thicknessEl.innerHTML = '<span id="thicknessVal">' + currentThickness + '</span> px';
    if (thicknessInput) thicknessInput.value = currentThickness;
}

// Пытаемся загрузить сохранённый проект
const loaded = loadFromLocalStorage();
if (loaded) {
    console.log('Проект загружен из localStorage');
    showToast('Проект восстановлен');
} else {
    saveHistory();
}

// ==========================================
// === ЭКСПОРТ И ИМПОРТ ПРОЕКТА (.suver) ===
// ==========================================

// 1. Создаём скрытый input для выбора файла
const suverFileInput = document.createElement('input');
suverFileInput.type = 'file';
suverFileInput.accept = '.suver';
suverFileInput.style.display = 'none';
document.body.appendChild(suverFileInput);

// 2. Функция экспорта
function exportToSuver() {
    const projectName = document.getElementById('projectName').value || 'Мой комикс';
    const safeName = projectName.replace(/[^a-z0-9а-яё]/gi, '_');
    const data = {
        version: STORAGE_VERSION,
        projectName: projectName,
        panelStates: panelStates,
        layers: layers,
        activeLayerId: activeLayerId,
        brushThickness: brushThickness,
        eraserThickness: eraserThickness,
        panelThickness: panelThickness,
        currentColor: currentColor,
        currentHue: currentHue,
        currentSat: currentSat,
        currentLight: currentLight,
        recentColors: recentColors,
        exportedAt: new Date().toISOString()
    };
    
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName + '.suver';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Проект сохранён как .suver 🐧');
}

// 3. Функция импорта
function importFromSuver(file) {
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const data = JSON.parse(e.target.result);
            if (!data || data.version !== STORAGE_VERSION) {
                showToast('Ошибка: неверная версия файла .suver');
                return;
            }
            panelStates = data.panelStates || [];
            layers = data.layers || [{ id: 1, name: 'Слой 1', visible: true, lines: [] }];
            activeLayerId = data.activeLayerId || 1;
            
            if (data.projectName) document.getElementById('projectName').value = data.projectName;
            brushThickness = data.brushThickness !== undefined ? data.brushThickness : 2;
            eraserThickness = data.eraserThickness !== undefined ? data.eraserThickness : 10;
            panelThickness = data.panelThickness !== undefined ? data.panelThickness : 3;
            
            if (data.currentColor) {
                currentColor = data.currentColor;
                currentHue = data.currentHue || 0;
                currentSat = data.currentSat || 0;
                currentLight = data.currentLight || 0;
                updateColorFromHSL();
            }
            if (data.recentColors) {
                recentColors = data.recentColors;
                renderRecentColors();
            }
            
            nextLayerId = Math.max(...layers.map(l => l.id)) + 1;
            nextLayerNum = layers.length + 1;
            history = [];
            historyStep = -1;
            editingPanelIndex = -1;
            selectedPanelIndex = -1;
            
            renderAll();
            saveHistory();
            showToast('Проект успешно загружен! 🚀');
        } catch (err) {
            console.error('Ошибка парсинга .suver:', err);
            showToast('Ошибка: файл повреждён');
        }
    };
    reader.readAsText(file);
}

// 4. Привязываем кнопку загрузки
const loadBtn = document.getElementById('loadProjectBtn');
if (loadBtn) {
    loadBtn.addEventListener('click', () => {
        if (confirm('Загрузить проект? Текущий несохранённый прогресс будет заменён.')) {
            suverFileInput.click();
        }
    });
}

suverFileInput.addEventListener('change', function(e) {
    if (e.target.files.length > 0) {
        importFromSuver(e.target.files[0]);
        suverFileInput.value = ''; // Сброс для повторного выбора
    }
});

// 5. Привязываем двойной клик к кнопке сохранения
const saveBtn = document.getElementById('saveBtn');
if (saveBtn) {
    saveBtn.addEventListener('dblclick', function(e) {
        e.preventDefault(); // Отменяем стандартный одинарный клик
        exportToSuver();
    });
}

// Устанавливаем размер холста при загрузке
updateCanvasSize();

renderAll();
console.log('Suver Pro Editor v2.3 loaded — autosave enabled');

// === DROPDOWN ШАБЛОНОВ (FIXED ПОЗИЦИОНИРОВАНИЕ) ===
const templateBtn = document.getElementById('templateBtn');
const templateDropdown = document.getElementById('templateDropdown');

if (templateBtn && templateDropdown) {
    templateBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        
        if (templateDropdown.style.display === 'none' || templateDropdown.style.display === '') {
            // Вычисляем координаты кнопки относительно viewport
            const rect = templateBtn.getBoundingClientRect();
            templateDropdown.style.position = 'fixed';
            templateDropdown.style.left = (rect.right + 8) + 'px';
            templateDropdown.style.top = rect.top + 'px';
            templateDropdown.style.display = 'block';
            templateDropdown.style.zIndex = '999999';
        } else {
            templateDropdown.style.display = 'none';
        }
    });
    
    // Закрытие при клике вне dropdown
    document.addEventListener('click', function (e) {
        if (!e.target.closest('#templateBtn') && !e.target.closest('#templateDropdown')) {
            templateDropdown.style.display = 'none';
        }
    });
}

document.addEventListener('click', function (e) {
    if (!e.target.closest('#templateBtn') && !e.target.closest('#templateDropdown')) {
        document.getElementById('templateDropdown').style.display = 'none';
    }
});