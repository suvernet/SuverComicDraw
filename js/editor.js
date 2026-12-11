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

// === СОСТОЯНИЕ ПАНЕЛЕЙ ===
function makePanelState(x, y, w, h, color) {
    return { x, y, w, h, color, lines: [] };
}

function makeLineState(points, stroke, strokeWidth, composite) {
    return { points, stroke, strokeWidth, composite };
}

function clonePanelStates() {
    return JSON.parse(JSON.stringify(panelStates));
}

// === РЕНДЕР ПАНЕЛЕЙ ===
function renderPanels() {
    panelLayer.destroyChildren();
    drawingLayer.destroyChildren();

    panelStates.forEach(function (state, index) {
        // Группа панели
        const group = new Konva.Group({
            x: state.x,
            y: state.y,
        });

        // Белый фон
        const fillRect = new Konva.Rect({
            width: state.w,
            height: state.h,
            fill: '#ffffff',
        });
        group.add(fillRect);

        // Рамка
        const borderRect = new Konva.Rect({
            width: state.w,
            height: state.h,
            stroke: state.color,
            strokeWidth: 3,
            fill: 'transparent',
        });
        group.add(borderRect);

        panelLayer.add(group);

        // Линии рисования внутри панели
        const lineGroup = new Konva.Group({
            x: state.x,
            y: state.y,
            clipFunc: function (ctx) {
                ctx.beginPath();
                ctx.rect(0, 0, state.w, state.h);
            },
        });

        state.lines.forEach(function (ln) {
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

    panelLayer.draw();
    drawingLayer.draw();
}

// === НАЙТИ ПАНЕЛЬ ПО КООРДИНАТАМ ===
function findPanelAt(x, y) {
    for (let i = panelStates.length - 1; i >= 0; i--) {
        const p = panelStates[i];
        if (x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h) {
            return { index: i, state: p };
        }
    }
    return null;
}

// === РИСОВАНИЕ (глобальные события) ===
stage.on('mousedown touchstart', function (e) {
    const pos = stage.getPointerPosition();

    if (currentTool === 'brush' || currentTool === 'eraser') {
        const panel = findPanelAt(pos.x, pos.y);

        if (panel) {
            // Рисуем внутри панели
            isDrawing = true;
            activePanel = panel;

            const localX = pos.x - panel.state.x;
            const localY = pos.y - panel.state.y;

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

            const lineGroups = drawingLayer.getChildren();
            const lineGroup = lineGroups[panel.index];
            lineGroup.add(currentLine);
            drawingLayer.draw();
        } else {
            // Рисуем на основном холсте (вне панелей)
            isDrawing = true;
            activePanel = null;

            const composite = currentTool === 'eraser' ? 'destination-out' : 'source-over';
            const stroke = currentTool === 'eraser' ? '#ffffff' : currentColor;

            currentLine = new Konva.Line({
                stroke: stroke,
                strokeWidth: currentThickness,
                globalCompositeOperation: composite,
                lineCap: 'round',
                lineJoin: 'round',
                points: [pos.x, pos.y],
            });

            drawingLayer.add(currentLine);
            drawingLayer.draw();
        }
    }
});
stage.on('mousemove touchmove', function (e) {
    if (!isDrawing || !currentLine) return;

    const pos = stage.getPointerPosition();

    if (activePanel) {
        // Рисуем внутри панели
        const localX = pos.x - activePanel.state.x;
        const localY = pos.y - activePanel.state.y;
        const pts = currentLine.points().concat([localX, localY]);
        currentLine.points(pts);
    } else {
        // Рисуем на основном холсте
        const pts = currentLine.points().concat([pos.x, pos.y]);
        currentLine.points(pts);
    }

    drawingLayer.batchDraw();
});

stage.on('mouseup touchend', function (e) {
    if (!isDrawing || !currentLine) return;

    isDrawing = false;

    if (activePanel) {
        // Сохраняем линию в состояние панели
        activePanel.state.lines.push(makeLineState(
            currentLine.points(),
            currentLine.stroke(),
            currentLine.strokeWidth(),
            currentLine.globalCompositeOperation()
        ));
    }
    // Если activePanel === null, линия уже в drawingLayer, ничего не сохраняем в state

    currentLine = null;
    activePanel = null;
    saveHistory();
});

// === ПЕРЕМЕЩЕНИЕ ПАНЕЛЕЙ (только в режиме "Панель") ===
let isDraggingPanel = false;
let dragPanelIndex = -1;
let dragOffsetX = 0;
let dragOffsetY = 0;

stage.on('mousedown touchstart', function (e) {
    if (currentTool !== 'panel') return;

    const pos = stage.getPointerPosition();
    const panel = findPanelAt(pos.x, pos.y);

    if (panel) {
        isDraggingPanel = true;
        dragPanelIndex = panel.index;
        dragOffsetX = pos.x - panel.state.x;
        dragOffsetY = pos.y - panel.state.y;
        selectedPanelIndex = panel.index;
    } else {
        selectedPanelIndex = -1;
    }
});

stage.on('mousemove touchmove', function (e) {
    if (!isDraggingPanel || dragPanelIndex < 0) return;

    const pos = stage.getPointerPosition();
    panelStates[dragPanelIndex].x = pos.x - dragOffsetX;
    panelStates[dragPanelIndex].y = pos.y - dragOffsetY;
    renderPanels();
});

stage.on('mouseup touchend', function (e) {
    if (isDraggingPanel) {
        isDraggingPanel = false;
        dragPanelIndex = -1;
        saveHistory();
    }
});

// === РЕСАЙЗ ПАНЕЛИ (правый нижний угол) ===
let isResizingPanel = false;
let resizePanelIndex = -1;
let resizeStartX = 0;
let resizeStartY = 0;
let resizeStartW = 0;
let resizeStartH = 0;

stage.on('mousedown touchstart', function (e) {
    if (currentTool !== 'panel' || selectedPanelIndex < 0) return;

    const pos = stage.getPointerPosition();
    const p = panelStates[selectedPanelIndex];
    const cornerSize = 20;

    // Проверяем клик по правому нижнему углу
    if (Math.abs(pos.x - (p.x + p.w)) < cornerSize && Math.abs(pos.y - (p.y + p.h)) < cornerSize) {
        isResizingPanel = true;
        resizePanelIndex = selectedPanelIndex;
        resizeStartX = pos.x;
        resizeStartY = pos.y;
        resizeStartW = p.w;
        resizeStartH = p.h;
    }
});

stage.on('mousemove touchmove', function (e) {
    if (!isResizingPanel || resizePanelIndex < 0) return;

    const pos = stage.getPointerPosition();
    const newW = Math.max(50, resizeStartW + (pos.x - resizeStartX));
    const newH = Math.max(50, resizeStartH + (pos.y - resizeStartY));

    panelStates[resizePanelIndex].w = newW;
    panelStates[resizePanelIndex].h = newH;
    renderPanels();
});

stage.on('mouseup touchend', function (e) {
    if (isResizingPanel) {
        isResizingPanel = false;
        resizePanelIndex = -1;
        saveHistory();
    }
});

// === СОЗДАНИЕ НОВОЙ ПАНЕЛИ ===
let isCreatingPanel = false;
let createStart = null;
let createPreview = null;

stage.on('mousedown touchstart', function (e) {
    if (currentTool !== 'panel' || selectedPanelIndex >= 0) return;

    const pos = stage.getPointerPosition();
    isCreatingPanel = true;
    createStart = pos;

    createPreview = new Konva.Rect({
        x: pos.x,
        y: pos.y,
        width: 0,
        height: 0,
        stroke: currentColor,
        strokeWidth: 2,
        dash: [5, 5],
        fill: 'rgba(254, 202, 87, 0.1)',
    });
    panelLayer.add(createPreview);
});

stage.on('mousemove touchmove', function (e) {
    if (!isCreatingPanel || !createPreview) return;

    const pos = stage.getPointerPosition();
    const w = pos.x - createStart.x;
    const h = pos.y - createStart.y;

    createPreview.width(Math.abs(w));
    createPreview.height(Math.abs(h));
    createPreview.x(w < 0 ? pos.x : createStart.x);
    createPreview.y(h < 0 ? pos.y : createStart.y);
    panelLayer.draw();
});

stage.on('mouseup touchend', function (e) {
    if (!isCreatingPanel || !createPreview) return;

    isCreatingPanel = false;

    const x = createPreview.x();
    const y = createPreview.y();
    const w = createPreview.width();
    const h = createPreview.height();

    createPreview.destroy();
    createPreview = null;

    if (w >= 50 && h >= 50) {
        const state = makePanelState(x, y, w, h, currentColor);
        panelStates.push(state);
        renderPanels();
        saveHistory();
        showToast('Панель создана');
    } else {
        panelLayer.draw();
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
        renderPanels();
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

// === ЦВЕТ И ТОЛЩИНА ===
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
    hueCursor.style.top = (100 - (currentHue / 360) * 100) + '%';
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
    currentHue = Math.round((1 - y) * 360);
    updateColorFromHSL();
});

document.addEventListener('mousemove', function (e) {
    if (isDraggingSatLight) handleSatLightMove(e);
    if (isDraggingHue) {
        const rect = hueSliderEl.getBoundingClientRect();
        const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        currentHue = Math.round((1 - y) * 360);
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

updateColorFromHSL();
renderPresets();
renderRecentColors();

const thickness = document.getElementById('thickness');
const thicknessVal = document.getElementById('thicknessVal');

// === ИСТОРИЯ ===
function saveHistory() {
    historyStep++;
    history = history.slice(0, historyStep);
    history.push(clonePanelStates());
    if (history.length > MAX_HISTORY) {
        history.shift();
        historyStep--;
    }
    updateUndoRedoButtons();
    updateHistoryCounter();
}

function restoreFromHistory() {
    panelStates = clonePanelStates(history[historyStep]);
    renderPanels();
    updateUndoRedoButtons();
    updateHistoryCounter();
}

function undo() {
    if (historyStep > 0) {
        historyStep--;
        restoreFromHistory();
        showToast('Отменено');
    }
}

function redo() {
    if (historyStep < history.length - 1) {
        historyStep++;
        restoreFromHistory();
        showToast('Повторено');
    }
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
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
        e.preventDefault();
        redo();
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedPanelIndex >= 0) {
            panelStates.splice(selectedPanelIndex, 1);
            selectedPanelIndex = -1;
            renderPanels();
            saveHistory();
            showToast('Панель удалена');
        }
    }
});

document.getElementById('clearBtn').addEventListener('click', function () {
    if (confirm('Очистить весь холст? Это действие можно отменить.')) {
        panelStates = [];
        selectedPanelIndex = -1;
        renderPanels();
        saveHistory();
        showToast('Холст очищен');
    }
});

// === ШАБЛОНЫ ===
document.getElementById('template1Btn').addEventListener('click', function () {
    panelStates = [];
    const s = makePanelState(50, 50, CANVAS_W - 100, CANVAS_H - 100, currentColor);
    panelStates.push(s);
    renderPanels();
    saveHistory();
    showToast('Шаблон: одна панель');
});

document.getElementById('template2Btn').addEventListener('click', function () {
    panelStates = [];
    const w = (CANVAS_W - 150) / 2;
    const s1 = makePanelState(50, 50, w, CANVAS_H - 100, currentColor);
    const s2 = makePanelState(CANVAS_W / 2 + 50, 50, w, CANVAS_H - 100, currentColor);
    panelStates.push(s1, s2);
    renderPanels();
    saveHistory();
    showToast('Шаблон: две панели');
});

document.getElementById('template4Btn').addEventListener('click', function () {
    panelStates = [];
    const w = (CANVAS_W - 150) / 2;
    const h = (CANVAS_H - 150) / 2;
    const coords = [
        [50, 50],
        [CANVAS_W / 2 + 50, 50],
        [50, CANVAS_H / 2 + 50],
        [CANVAS_W / 2 + 50, CANVAS_H / 2 + 50],
    ];
    coords.forEach(function (c) {
        panelStates.push(makePanelState(c[0], c[1], w, h, currentColor));
    });
    renderPanels();
    saveHistory();
    showToast('Шаблон: сетка 2x2');
});

document.getElementById('template9Btn').addEventListener('click', function () {
    panelStates = [];
    const w = (CANVAS_W - 200) / 3;
    const h = (CANVAS_H - 200) / 3;
    for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
            panelStates.push(makePanelState(
                50 + col * (w + 25),
                50 + row * (h + 25),
                w, h, currentColor
            ));
        }
    }
    renderPanels();
    saveHistory();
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
        tempCanvas.width = img.width;
        tempCanvas.height = img.height;
        const ctx = tempCanvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const wmH = 50;
        const wmY = img.height - wmH;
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
    const toolNames = {
        brush: 'Кисть',
        eraser: 'Ластик',
        panel: 'Панель',
        text: 'Текст',
    };
    document.getElementById('currentTool').textContent = toolNames[currentTool] || currentTool;
    document.getElementById('currentColor').textContent = currentColor;
    document.getElementById('currentThickness').textContent = currentThickness;
}

saveHistory();
renderPanels();
console.log('Suver Pro Editor v1.5 loaded — clean architecture');