/*
 * Файл: js/app.js
 * Назначение: Точка входа редактора Suver Pro v3.4.
 * Модальное окно для текста, отдельный слой "Текст", автопереключение.
 */
import { state, konva, STORAGE_KEY, STORAGE_VERSION } from './state.js';
import { getCanvasCoords, findPanelAt, makePanelState, makeLineState, hexToHsl } from './utils.js';
import { showToast } from './ui/toast.js';
import { initColorPicker, updateColorFromHSL, renderRecentColors } from './ui/color.js';
import { saveHistory, initHistoryShortcuts, setHistoryCallbacks, undo, redo } from './history.js';
import { renderAll, renderLayersUI, updateLayerControls, applyLayerBlendMode, applyLayerOpacity } from './render.js';
import { initMenu, showHotkeys, showAbout } from './ui/menu.js';
import { updateCursorCoords, updateCanvasInfo, updateCounts, updateToolInfo, updateZoomUI, markSaved } from './ui/statusbar.js';

function refreshIcons() {
    if (window.lucide && window.lucide.createIcons) {
        try { window.lucide.createIcons(); } catch (e) {}
    }
}

function safeAddListener(id, event, handler) {
    const el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
}

// === KONVA ===
function initKonva() {
    konva.stage = new Konva.Stage({ container: 'canvas-container', width: state.CANVAS_W, height: state.CANVAS_H });
    konva.backgroundLayer = new Konva.Layer();
    konva.panelLayer = new Konva.Layer();
    konva.drawingLayer = new Konva.Layer();
    konva.uiLayer = new Konva.Layer();
    konva.stage.add(konva.backgroundLayer);
    konva.stage.add(konva.panelLayer);
    konva.stage.add(konva.drawingLayer);
    konva.stage.add(konva.uiLayer);
    konva.bgRect = new Konva.Rect({ width: state.CANVAS_W, height: state.CANVAS_H, fill: '#ffffff' });
    konva.backgroundLayer.add(konva.bgRect);
    konva.backgroundLayer.draw();
}

// === РАЗМЕР ХОЛСТА ===
function updateCanvasSize() {
    const area = document.querySelector('.canvas-area');
    if (area) {
        state.CANVAS_W = Math.max(800, area.clientWidth - 20);
        state.CANVAS_H = Math.max(600, area.clientHeight - 20);
    } else {
        state.CANVAS_W = Math.max(800, window.innerWidth - 362);
        state.CANVAS_H = Math.max(600, window.innerHeight - 108);
    }
    konva.stage.width(state.CANVAS_W);
    konva.stage.height(state.CANVAS_H);
    konva.bgRect.width(state.CANVAS_W);
    konva.bgRect.height(state.CANVAS_H);
    konva.stage.batchDraw();
    updateCanvasInfo();
}

// === LOCALSTORAGE ===
function saveToLocalStorage() {
    try {
        const data = {
            version: STORAGE_VERSION, panels: state.panelStates, layers: state.layers,
            activeLayerId: state.activeLayerId, brushThickness: state.brushThickness,
            eraserThickness: state.eraserThickness, panelThickness: state.panelThickness,
            textFontSize: state.textFontSize,
            projectName: document.getElementById('projectName').value, currentColor: state.currentColor,
            currentThickness: state.currentThickness, recentColors: state.recentColors,
            currentHue: state.currentHue, currentSat: state.currentSat, currentLight: state.currentLight,
            savedAt: new Date().toISOString(),
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        markSaved();
    } catch (e) { console.warn('localStorage save failed:', e); }
}

function loadFromLocalStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        const data = JSON.parse(raw);
        if (!data || data.version !== STORAGE_VERSION) return false;
        state.panelStates = data.panels || [];
        state.layers = data.layers || [
            { id: 1, name: 'Рисунок', type: 'drawing', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] },
            { id: 2, name: 'Текст', type: 'text', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] }
        ];
        state.layers.forEach(l => {
            if (l.opacity === undefined) l.opacity = 100;
            if (l.blendMode === undefined) l.blendMode = 'source-over';
            if (l.locked === undefined) l.locked = false;
            if (!l.texts) l.texts = [];
            if (!l.type) l.type = 'drawing';
        });
        state.activeLayerId = data.activeLayerId || 1;
        state.nextLayerId = Math.max.apply(null, state.layers.map(l => l.id)) + 1;
        state.nextLayerNum = state.layers.length + 1;
        if (data.projectName) document.getElementById('projectName').value = data.projectName;
        if (data.brushThickness !== undefined) state.brushThickness = data.brushThickness;
        if (data.eraserThickness !== undefined) state.eraserThickness = data.eraserThickness;
        if (data.panelThickness !== undefined) state.panelThickness = data.panelThickness;
        if (data.textFontSize !== undefined) state.textFontSize = data.textFontSize;
        if (data.recentColors) { state.recentColors = data.recentColors; renderRecentColors(); }
        if (data.currentColor) {
            state.currentColor = data.currentColor;
            const hsl = hexToHsl(data.currentColor);
            state.currentHue = hsl.h; state.currentSat = hsl.s; state.currentLight = hsl.l;
            updateColorFromHSL();
        }
        return true;
    } catch (e) { console.warn('localStorage load failed:', e); return false; }
}

function clearLocalStorage() { localStorage.removeItem(STORAGE_KEY); showToast('Проект сброшен'); }

// === ЭКСПОРТ/ИМПОРТ .SUVER ===
let suverFileInput;
function exportToSuver() {
    const projectName = document.getElementById('projectName').value || 'Мой комикс';
    const safeName = projectName.replace(/[^a-z0-9а-яё]/gi, '_');
    const data = {
        version: STORAGE_VERSION, projectName, panelStates: state.panelStates, layers: state.layers,
        activeLayerId: state.activeLayerId, brushThickness: state.brushThickness,
        eraserThickness: state.eraserThickness, panelThickness: state.panelThickness,
        textFontSize: state.textFontSize,
        currentColor: state.currentColor, currentHue: state.currentHue, currentSat: state.currentSat,
        currentLight: state.currentLight, recentColors: state.recentColors, exportedAt: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = safeName + '.suver';
    document.body.appendChild(link); link.click();
    document.body.removeChild(link); URL.revokeObjectURL(url);
    showToast('Проект сохранён как .suver');
}

function importFromSuver(file) {
    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = JSON.parse(e.target.result);
            if (!data || data.version !== STORAGE_VERSION) { showToast('Ошибка: неверная версия .suver'); return; }
            state.panelStates = data.panelStates || [];
            state.layers = data.layers || [
                { id: 1, name: 'Рисунок', type: 'drawing', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] },
                { id: 2, name: 'Текст', type: 'text', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] }
            ];
            state.layers.forEach(l => {
                if (l.opacity === undefined) l.opacity = 100;
                if (l.blendMode === undefined) l.blendMode = 'source-over';
                if (l.locked === undefined) l.locked = false;
                if (!l.texts) l.texts = [];
                if (!l.type) l.type = 'drawing';
            });
            state.activeLayerId = data.activeLayerId || 1;
            if (data.projectName) document.getElementById('projectName').value = data.projectName;
            state.brushThickness = data.brushThickness !== undefined ? data.brushThickness : 2;
            state.eraserThickness = data.eraserThickness !== undefined ? data.eraserThickness : 10;
            state.panelThickness = data.panelThickness !== undefined ? data.panelThickness : 3;
            state.textFontSize = data.textFontSize !== undefined ? data.textFontSize : 24;
            if (data.currentColor) {
                state.currentColor = data.currentColor;
                state.currentHue = data.currentHue || 0; state.currentSat = data.currentSat || 0; state.currentLight = data.currentLight || 0;
                updateColorFromHSL();
            }
            if (data.recentColors) { state.recentColors = data.recentColors; renderRecentColors(); }
            state.nextLayerId = Math.max(...state.layers.map(l => l.id)) + 1;
            state.nextLayerNum = state.layers.length + 1;
            state.history = []; state.historyStep = -1;
            state.editingPanelIndex = -1; state.selectedPanelIndex = -1;
            renderAll(); saveHistory();
            showToast('Проект загружен');
        } catch (err) { console.error(err); showToast('Файл повреждён'); }
    };
    reader.readAsText(file);
}

// === ЗУМ ===
function applyZoom(newScale) {
    newScale = Math.max(0.1, Math.min(newScale, 5));
    const center = { x: state.CANVAS_W / 2, y: state.CANVAS_H / 2 };
    const mpt = { x: (center.x - konva.stage.x()) / konva.stage.scaleX(), y: (center.y - konva.stage.y()) / konva.stage.scaleY() };
    konva.stage.scale({ x: newScale, y: newScale });
    konva.stage.position({ x: center.x - mpt.x * newScale, y: center.y - mpt.y * newScale });
    konva.stage.batchDraw();
    state.currentZoom = newScale;
    updateZoomUI();
}

// === PNG ===
function savePNG() {
    const dataURL = konva.stage.toDataURL({ pixelRatio: 2 });
    const img = new Image();
    img.onload = function () {
        const tc = document.createElement('canvas');
        tc.width = img.width; tc.height = img.height;
        const ctx = tc.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const wmH = 50, wmY = img.height - wmH;
        ctx.fillStyle = 'rgba(10,13,24,0.85)'; ctx.fillRect(0, wmY, img.width, wmH);
        ctx.fillStyle = '#feca57'; ctx.font = 'bold 22px -apple-system, sans-serif';
        ctx.fillText('Создано в Suver Pro', 20, wmY + 32);
        ctx.fillStyle = '#ffffff'; ctx.font = '20px -apple-system, sans-serif';
        ctx.fillText('suver.pro', img.width - 110, wmY + 32);
        const link = document.createElement('a');
        link.download = (document.getElementById('projectName').value || 'comic') + '.png';
        link.href = tc.toDataURL('image/png'); link.click();
        showToast('PNG сохранён');
    };
    img.src = dataURL;
}

// === ПРОЕКТНЫЕ ДЕЙСТВИЯ ===
function newProject() {
    if (!confirm('Создать новый проект? Текущий прогресс будет удалён.')) return;
    clearLocalStorage();
    state.panelStates = []; state.selectedPanelIndex = -1; state.editingPanelIndex = -1;
    state.layers = [
        { id: 1, name: 'Рисунок', type: 'drawing', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] },
        { id: 2, name: 'Текст', type: 'text', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] }
    ];
    state.activeLayerId = 1; state.nextLayerId = 3; state.nextLayerNum = 3;
    state.brushThickness = 4; state.eraserThickness = 10; state.panelThickness = 3; state.textFontSize = 24;
    state.currentThickness = state.brushThickness;
    state.history = []; state.historyStep = -1;
    document.getElementById('projectName').value = 'Мой комикс';
    saveHistory(); renderAll(); showToast('Новый проект создан');
}

function clearCanvas() {
    if (!confirm('Очистить весь холст?')) return;
    state.panelStates = []; state.selectedPanelIndex = -1; state.editingPanelIndex = -1;
    state.layers.forEach(l => { l.lines = []; l.texts = []; });
    renderAll(); saveHistory(); showToast('Холст очищен');
}

function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
}

// === РИСОВАНИЕ ===
function initDrawing() {
    konva.stage.on('mousedown touchstart', function (e) {
        if (state.currentTool !== 'brush' && state.currentTool !== 'eraser') return;
        if (e.evt.button === 1) return;
                const activeLayer = state.layers.find(l => l.id === state.activeLayerId);
        if (activeLayer && activeLayer.locked) {
            showToast('Слой "' + activeLayer.name + '" заблокирован');
            return;
        }
        // Защита: нельзя рисовать на текстовом слое
        if (activeLayer && activeLayer.type === 'text') {
            showToast('Нельзя рисовать на текстовом слое');
            return;
        }
        const pos = getCanvasCoords();
        state.isDrawing = true;
        state.activePanel = findPanelAt(pos.x, pos.y);
        const stroke = state.currentTool === 'eraser' ? '#ffffff' : state.currentColor;
        state.currentLine = new Konva.Line({ stroke, strokeWidth: state.currentThickness, lineCap: 'round', lineJoin: 'round', points: [pos.x, pos.y] });
        konva.drawingLayer.add(state.currentLine);
        konva.drawingLayer.draw();
    });
    konva.stage.on('mousemove touchmove', function () {
        if (!state.isDrawing || !state.currentLine) return;
        const pos = getCanvasCoords();
        state.currentLine.points(state.currentLine.points().concat([pos.x, pos.y]));
        konva.drawingLayer.batchDraw();
    });
    konva.stage.on('mouseup touchend', function () {
        if (!state.isDrawing || !state.currentLine) return;
        state.isDrawing = false;
        const ls = makeLineState(state.currentLine.points(), state.currentLine.stroke(), state.currentLine.strokeWidth(), state.activePanel ? state.activePanel.index : null);
        const layer = state.layers.find(l => l.id === state.activeLayerId);
        if (layer) layer.lines.push(ls);
        state.currentLine.destroy(); state.currentLine = null; state.activePanel = null;
        saveHistory(); renderAll(); updateCounts();
    });
}

// === ПАНЕЛИ ===
function initPanels() {
    konva.stage.on('mousedown touchstart', function (e) {
        if (state.editingPanelIndex >= 0 || state.currentTool !== 'panel' || e.evt.button === 1) return;
        const pos = getCanvasCoords();
        const panel = findPanelAt(pos.x, pos.y);
        if (panel && state.selectedPanelIndex === panel.index) {
            const p = state.panelStates[state.selectedPanelIndex];
            if (Math.abs(pos.x - (p.x + p.w)) < 20 && Math.abs(pos.y - (p.y + p.h)) < 20) {
                state.isResizingPanel = true; state.resizePanelIndex = state.selectedPanelIndex;
                state.resizeStartX = pos.x; state.resizeStartY = pos.y; state.resizeStartW = p.w; state.resizeStartH = p.h;
                state.resizeStartPX = p.x; state.resizeStartPY = p.y; state.resizeHandleCorner = 'br';
                return;
            }
        }
        if (panel) {
            state.isDraggingPanel = true; state.dragPanelIndex = panel.index;
            state.dragOffsetX = pos.x - panel.state.x; state.dragOffsetY = pos.y - panel.state.y;
            state.selectedPanelIndex = panel.index; renderAll();
        } else {
            state.selectedPanelIndex = -1; state.isCreatingPanel = true; state.createStart = pos;
            state.createPreview = new Konva.Rect({ x: pos.x, y: pos.y, width: 0, height: 0, stroke: state.currentColor, strokeWidth: 2, dash: [5,5], fill: 'rgba(254,202,87,0.1)' });
            konva.panelLayer.add(state.createPreview); renderAll();
        }
    });
    konva.stage.on('mousemove touchmove', function (e) {
        if (state.editingPanelIndex >= 0 || state.currentTool !== 'panel' || e.evt.button === 1) return;
        if (state.isDraggingPanel && state.dragPanelIndex >= 0) {
            const pos = getCanvasCoords();
            state.panelStates[state.dragPanelIndex].x = pos.x - state.dragOffsetX;
            state.panelStates[state.dragPanelIndex].y = pos.y - state.dragOffsetY;
            renderAll(); return;
        }
        if (state.isResizingPanel && state.resizePanelIndex >= 0) {
            const pos = getCanvasCoords(); const p = state.panelStates[state.resizePanelIndex];
            const dx = pos.x - state.resizeStartX, dy = pos.y - state.resizeStartY;
            let newX = state.resizeStartPX, newY = state.resizeStartPY, newW = state.resizeStartW, newH = state.resizeStartH;
            if (state.resizeHandleCorner === 'tl') { newW = Math.max(50, state.resizeStartW - dx); newH = Math.max(50, state.resizeStartH - dy); newX = state.resizeStartPX + (state.resizeStartW - newW); newY = state.resizeStartPY + (state.resizeStartH - newH); }
            else if (state.resizeHandleCorner === 'tr') { newW = Math.max(50, state.resizeStartW + dx); newH = Math.max(50, state.resizeStartH - dy); newY = state.resizeStartPY + (state.resizeStartH - newH); }
            else if (state.resizeHandleCorner === 'bl') { newW = Math.max(50, state.resizeStartW - dx); newH = Math.max(50, state.resizeStartH + dy); newX = state.resizeStartPX + (state.resizeStartW - newW); }
            else if (state.resizeHandleCorner === 'br') { newW = Math.max(50, state.resizeStartW + dx); newH = Math.max(50, state.resizeStartH + dy); }
            p.x = newX; p.y = newY; p.w = newW; p.h = newH; renderAll(); return;
        }
        if (state.isCreatingPanel && state.createPreview) {
            const pos = getCanvasCoords(); const w = pos.x - state.createStart.x, h = pos.y - state.createStart.y;
            state.createPreview.width(Math.abs(w)); state.createPreview.height(Math.abs(h));
            state.createPreview.x(w < 0 ? pos.x : state.createStart.x); state.createPreview.y(h < 0 ? pos.y : state.createStart.y);
            konva.panelLayer.draw();
        }
    });
    konva.stage.on('mouseup touchend', function (e) {
        if (state.editingPanelIndex >= 0 || state.currentTool !== 'panel' || e.evt.button === 1) return;
        if (state.isDraggingPanel) { state.isDraggingPanel = false; state.dragPanelIndex = -1; saveHistory(); return; }
        if (state.isResizingPanel) { state.isResizingPanel = false; state.resizePanelIndex = -1; state.resizeHandleCorner = null; konva.stage.container().style.cursor = 'default'; saveHistory(); return; }
        if (state.isCreatingPanel && state.createPreview) {
            state.isCreatingPanel = false;
            const x = state.createPreview.x(), y = state.createPreview.y(), w = state.createPreview.width(), h = state.createPreview.height();
            state.createPreview.destroy(); state.createPreview = null;
            if (w >= 50 && h >= 50) { state.panelStates.push(makePanelState(x, y, w, h, state.currentColor)); renderAll(); saveHistory(); updateCounts(); showToast('Панель создана'); }
            else konva.panelLayer.draw();
        }
    });
}

// === ЗУМ/ПАНОРАМИРОВАНИЕ ===
function initZoom() {
    konva.stage.on('wheel', function (e) {
        e.evt.preventDefault();
        const oldScale = konva.stage.scaleX();
        const pointer = konva.stage.getPointerPosition();
        const mpt = { x: (pointer.x - konva.stage.x()) / oldScale, y: (pointer.y - konva.stage.y()) / oldScale };
        const delta = e.evt.deltaY > 0 ? -0.1 : 0.1;
        const newScale = Math.max(0.1, Math.min(oldScale + delta, 5));
        konva.stage.scale({ x: newScale, y: newScale });
        konva.stage.position({ x: pointer.x - mpt.x * newScale, y: pointer.y - mpt.y * newScale });
        konva.stage.batchDraw();
        state.currentZoom = newScale;
        updateZoomUI();
    });
    konva.stage.on('mousedown', function (e) {
        if (e.evt.button === 1) {
            state.isPanning = true; state.panStart = { x: e.evt.clientX, y: e.evt.clientY };
            state.stageStart = { x: konva.stage.x(), y: konva.stage.y() };
            konva.stage.container().style.cursor = 'grabbing'; e.evt.preventDefault();
        }
    });
    konva.stage.on('mousemove', function (e) {
        if (!state.isPanning) return;
        konva.stage.position({ x: state.stageStart.x + (e.evt.clientX - state.panStart.x), y: state.stageStart.y + (e.evt.clientY - state.panStart.y) });
        konva.stage.batchDraw();
    });
    konva.stage.on('mouseup', function (e) {
        if (e.evt.button === 1 && state.isPanning) { state.isPanning = false; konva.stage.container().style.cursor = state.currentTool === 'panel' ? 'crosshair' : 'default'; }
    });
    konva.stage.on('mousemove', function () { const pos = getCanvasCoords(); updateCursorCoords(Math.round(pos.x), Math.round(pos.y)); });

    safeAddListener('zoomInBtn', 'click', () => applyZoom(state.currentZoom + 0.2));
    safeAddListener('zoomOutBtn', 'click', () => applyZoom(state.currentZoom - 0.2));
    safeAddListener('zoomResetBtn', 'click', () => { konva.stage.position({x:0,y:0}); applyZoom(1); });
}

// === ИНСТРУМЕНТЫ ===
function initToolbar() {
    document.querySelectorAll('.tool-btn[data-tool]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            document.querySelectorAll('.tool-btn[data-tool]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.currentTool = btn.dataset.tool;
            state.selectedPanelIndex = -1;

            // Автопереключение на слой "Текст" при выборе инструмента Текст
            if (state.currentTool === 'text') {
                const textLayer = state.layers.find(l => l.type === 'text');
                if (textLayer) state.activeLayerId = textLayer.id;
            }
            // Автопереключение на слой "Рисунок" при выборе Кисти/Ластика
            if (state.currentTool === 'brush' || state.currentTool === 'eraser') {
                const drawLayer = state.layers.find(l => l.type === 'drawing');
                if (drawLayer) state.activeLayerId = drawLayer.id;
            }

            updateProperties();
            updateCursor();
            renderAll();
            updateToolInfo();
        });
    });
}
function updateCursor() { konva.stage.container().style.cursor = state.currentTool === 'panel' ? 'crosshair' : 'default'; }

function updateProperties() {
    const thicknessEl = document.getElementById('currentThickness');
    const labelEl = document.getElementById('thicknessLabel');
    const labelNames = { brush: 'Толщина кисти', eraser: 'Толщина ластика', panel: 'Толщина панели', text: 'Размер текста' };
    if (state.currentTool === 'text') state.currentThickness = state.textFontSize;
    else if (state.currentTool === 'brush') state.currentThickness = state.brushThickness;
    else if (state.currentTool === 'eraser') state.currentThickness = state.eraserThickness;
    else if (state.currentTool === 'panel') state.currentThickness = state.panelThickness;
    if (thicknessEl) thicknessEl.innerHTML = '<span id="thicknessVal">' + state.currentThickness + '</span> px';
    if (labelEl) labelEl.textContent = labelNames[state.currentTool] || 'Толщина';
    if (state.thicknessInput) {
        state.thicknessInput.value = state.currentThickness;
        state.thicknessInput.max = state.currentTool === 'text' ? '100' : '50';
    }
    updateToolInfo();
}

// === ТОЛЩИНА ===
function initThickness() {
    state.thicknessInput = document.getElementById('thicknessInput');
    state.thicknessVal = document.getElementById('thicknessVal');
    if (!state.thicknessInput) return;
    state.thicknessInput.addEventListener('input', function (e) {
        state.currentThickness = parseInt(e.target.value, 10);
        state.thicknessVal.textContent = state.currentThickness;
        if (state.currentTool === 'brush') state.brushThickness = state.currentThickness;
        else if (state.currentTool === 'eraser') state.eraserThickness = state.currentThickness;
        else if (state.currentTool === 'panel') state.panelThickness = state.currentThickness;
        else if (state.currentTool === 'text') {
            state.textFontSize = state.currentThickness;
            state.layers.forEach(layer => {
                if (layer.texts) layer.texts.forEach(t => t.fontSize = state.textFontSize);
            });
            renderAll();
        }
        updateToolInfo();
    });
}

// === СЛОИ ===
function initLayerButtons() {
    safeAddListener('addLayerBtn', 'click', function () {
        state.layers.push({ id: state.nextLayerId, name: 'Слой ' + state.nextLayerNum, type: 'drawing', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] });
        state.activeLayerId = state.nextLayerId; state.nextLayerId++; state.nextLayerNum++;
        renderAll(); saveHistory(); updateCounts(); showToast('Слой добавлен');
    });
    safeAddListener('duplicateLayerBtn', 'click', function () {
        const a = state.layers.find(l => l.id === state.activeLayerId); if (!a) return;
        const c = { id: state.nextLayerId, name: a.name + ' (копия)', type: a.type || 'drawing', visible: true, opacity: a.opacity, blendMode: a.blendMode, locked: a.locked, lines: JSON.parse(JSON.stringify(a.lines)), texts: JSON.parse(JSON.stringify(a.texts || [])) };
        state.nextLayerId++;
        const idx = state.layers.findIndex(l => l.id === state.activeLayerId);
        state.layers.splice(idx + 1, 0, c); state.activeLayerId = c.id;
        renderAll(); saveHistory(); updateCounts(); showToast('Слой дублирован');
    });
    safeAddListener('mergeDownBtn', 'click', function () {
        const idx = state.layers.findIndex(l => l.id === state.activeLayerId);
        if (idx <= 0) { showToast('Нет слоя ниже'); return; }
        const a = state.layers[idx], b = state.layers[idx - 1];
        b.lines = b.lines.concat(a.lines);
        if (b.texts && a.texts) b.texts = b.texts.concat(a.texts);
        state.layers.splice(idx, 1); state.activeLayerId = b.id;
        renderAll(); saveHistory(); updateCounts(); showToast('Слои объединены');
    });
    safeAddListener('mergeAllBtn', 'click', function () {
        if (state.layers.length <= 1) { showToast('Только один слой'); return; }
        const f = state.layers[0], allLines = [], allTexts = [];
        state.layers.forEach(l => { allLines.push.apply(allLines, l.lines); if (l.texts) allTexts.push.apply(allTexts, l.texts); });
        f.lines = allLines; f.texts = allTexts; f.name = 'Объединённый'; state.layers = [f]; state.activeLayerId = f.id;
        renderAll(); saveHistory(); updateCounts(); showToast('Все слои объединены');
    });
    safeAddListener('layerUpBtn', 'click', function () {
        const idx = state.layers.findIndex(l => l.id === state.activeLayerId);
        if (idx < state.layers.length - 1) { const t = state.layers[idx]; state.layers[idx] = state.layers[idx+1]; state.layers[idx+1] = t; renderAll(); saveHistory(); }
    });
    safeAddListener('layerDownBtn', 'click', function () {
        const idx = state.layers.findIndex(l => l.id === state.activeLayerId);
        if (idx > 0) { const t = state.layers[idx]; state.layers[idx] = state.layers[idx-1]; state.layers[idx-1] = t; renderAll(); saveHistory(); }
    });
    safeAddListener('removeLayerBtn', 'click', function () {
        if (state.layers.length <= 1) { showToast('Нельзя удалить последний слой'); return; }
        state.layers = state.layers.filter(l => l.id !== state.activeLayerId);
        state.activeLayerId = state.layers[state.layers.length - 1].id;
        renderAll(); saveHistory(); updateCounts(); showToast('Слой удалён');
    });
    safeAddListener('clearLayerBtn', 'click', function () {
        const layer = state.layers.find(l => l.id === state.activeLayerId);
        if (!layer) return;
        if (layer.lines.length === 0 && (!layer.texts || layer.texts.length === 0)) { showToast('Слой уже пуст'); return; }
        if (!confirm('Очистить слой "' + layer.name + '"? Все линии и текст будут удалены.')) return;
        layer.lines = []; layer.texts = [];
        renderAll(); saveHistory(); showToast('Слой очищен');
    });

    const blendSelect = document.getElementById('layer-blend-mode-global');
    if (blendSelect) blendSelect.addEventListener('change', function () { applyLayerBlendMode(this.value); });
    const opacitySlider = document.getElementById('layer-opacity-slider-global');
    const opacityVal = document.getElementById('layer-opacity-val-global');
    if (opacitySlider) {
        opacitySlider.addEventListener('input', function () {
            if (opacityVal) opacityVal.value = this.value;
            applyLayerOpacity(this.value);
        });
        opacitySlider.addEventListener('change', () => { saveHistory(); });
    }
    if (opacityVal) {
        opacityVal.addEventListener('input', function () {
            let v = parseInt(this.value, 10);
            if (isNaN(v)) return;
            v = Math.max(0, Math.min(100, v));
            if (opacitySlider) opacitySlider.value = v;
            applyLayerOpacity(v);
        });
        opacityVal.addEventListener('change', () => { saveHistory(); });
    }
}
// === МОДАЛЬНОЕ ОКНО ТЕКСТА (С СИНХРОНИЗАЦИЕЙ ЦВЕТА) ===
function initTextModal() {
    const modal = document.getElementById('text-modal');
    if (!modal) return;

    const overlay = modal.querySelector('.text-modal-overlay');
    const input = document.getElementById('text-modal-input');
    const fontSelect = document.getElementById('text-modal-font');
    const sizeInput = document.getElementById('text-modal-size');
    const boldBtn = document.getElementById('text-modal-bold');
    const italicBtn = document.getElementById('text-modal-italic');
    const colorInput = document.getElementById('text-modal-color');
    const closeBtn = document.getElementById('textModalCloseBtn');
    const cancelBtn = document.getElementById('textModalCancelBtn');
    const applyBtn = document.getElementById('textModalApplyBtn');

    let pendingTextData = null;
    let isEditing = false;
    let editingTextId = null;

    function openModal(x, y, existingText) {
        pendingTextData = { x, y };
        if (existingText) {
            isEditing = true;
            editingTextId = existingText.id;
            input.value = existingText.content;
            fontSelect.value = existingText.fontFamily || 'Anime Ace';
            sizeInput.value = existingText.fontSize || 24;
            colorInput.value = existingText.color || '#000000';
            if (existingText.bold) boldBtn.classList.add('active'); else boldBtn.classList.remove('active');
            if (existingText.italic) italicBtn.classList.add('active'); else italicBtn.classList.remove('active');
        } else {
            isEditing = false;
            editingTextId = null;
            input.value = '';
            fontSelect.value = 'Anime Ace';
            sizeInput.value = state.textFontSize || 24;
            colorInput.value = state.currentColor;
            boldBtn.classList.remove('active');
            italicBtn.classList.remove('active');
        }
        modal.style.display = 'flex';
        input.focus();
    }

    function closeModal() {
        modal.style.display = 'none';
        pendingTextData = null;
        isEditing = false;
        editingTextId = null;
    }

    function applyText() {
        const content = input.value.trim();
        const activeLayer = state.layers.find(l => l.id === state.activeLayerId);

        if (isEditing && editingTextId !== null) {
            let found = null;
            state.layers.forEach(layer => {
                if (layer.texts) {
                    const t = layer.texts.find(x => x.id === editingTextId);
                    if (t) found = t;
                }
            });
            if (found) {
                if (content === '') {
                    state.layers.forEach(layer => {
                        if (layer.texts) layer.texts = layer.texts.filter(x => x.id !== editingTextId);
                    });
                } else {
                    found.content = content;
                    found.fontFamily = fontSelect.value;
                    found.fontSize = parseInt(sizeInput.value, 10) || 24;
                    found.color = colorInput.value;
                    found.bold = boldBtn.classList.contains('active');
                    found.italic = italicBtn.classList.contains('active');
                }
            }
        } else {
            if (!activeLayer || activeLayer.type !== 'text') {
                showToast('Слой "Текст" не найден');
                closeModal();
                return;
            }
            if (content !== '') {
                const newText = {
                    id: Date.now(),
                    x: pendingTextData.x,
                    y: pendingTextData.y,
                    content: content,
                    fontSize: parseInt(sizeInput.value, 10) || 24,
                    fontFamily: fontSelect.value,
                    bold: boldBtn.classList.contains('active'),
                    italic: italicBtn.classList.contains('active'),
                    color: colorInput.value,
                    layerId: activeLayer.id,
                };
                if (!activeLayer.texts) activeLayer.texts = [];
                activeLayer.texts.push(newText);
            }
        }

        closeModal();
        renderAll();
        document.dispatchEvent(new CustomEvent('saveHistory'));
    }

    // СИНХРОНИЗАЦИЯ: меняем цвет в модалке -> обновляем палитру и статус-бар
    colorInput.addEventListener('input', function () {
        state.currentColor = this.value;
        const hsl = hexToHsl(this.value);
        state.currentHue = hsl.h;
        state.currentSat = hsl.s;
        state.currentLight = hsl.l;
        updateColorFromHSL();
        document.dispatchEvent(new CustomEvent('colorChanged'));
        updateToolInfo();
    });

    // СИНХРОНИЗАЦИЯ: меняем цвет в палитре при открытой модалке -> обновляем квадратик в модалке
    document.addEventListener('colorChanged', function () {
        if (modal.style.display !== 'none') {
            colorInput.value = state.currentColor;
        }
    });

    closeBtn.addEventListener('click', closeModal);
    cancelBtn.addEventListener('click', closeModal);
    applyBtn.addEventListener('click', applyText);
    overlay.addEventListener('click', closeModal);

    input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && e.ctrlKey) {
            e.preventDefault();
            applyText();
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            closeModal();
        }
    });

    boldBtn.addEventListener('click', () => boldBtn.classList.toggle('active'));
    italicBtn.addEventListener('click', () => italicBtn.classList.toggle('active'));

    window.openTextModal = openModal;
}
// === ТЕКСТОВЫЙ ИНСТРУМЕНТ (АВТО-СОЗДАНИЕ СЛОЯ) ===
function initTextTool() {
    konva.stage.on('click', function (e) {
        if (state.currentTool !== 'text') return;
        if (e.target.name() === 'text-object') return;

        const pos = getCanvasCoords();

        // 1. Ищем слой "Текст"
        let textLayer = state.layers.find(l => l.type === 'text');

        // 2. Если его нет — создаём на лету!
        if (!textLayer) {
            textLayer = {
                id: state.nextLayerId,
                name: 'Текст',
                type: 'text',
                visible: true,
                opacity: 100,
                blendMode: 'source-over',
                locked: false,
                lines: [],
                texts: []
            };
            state.layers.push(textLayer);
            state.nextLayerId++;
            state.nextLayerNum++;
            state.activeLayerId = textLayer.id;
            showToast('Слой "Текст" создан автоматически');
            renderLayersUI(); // Обновляем правую панель
        } else {
            // Если есть — просто переключаемся на него
            state.activeLayerId = textLayer.id;
            renderLayersUI();
        }

        if (textLayer.locked) { showToast('Слой заблокирован'); return; }

        // 3. Открываем модалку
        window.openTextModal(pos.x, pos.y, null);
    });

    konva.stage.on('dblclick', function (e) {
        if (state.currentTool !== 'text') return;
        const shape = e.target;
        if (shape && shape.name() === 'text-object') {
            const txtId = shape.getAttr('textId');
            let found = null;
            state.layers.forEach(layer => {
                if (layer.texts) {
                    const t = layer.texts.find(x => x.id === txtId);
                    if (t) found = t;
                }
            });
            if (found) {
                window.openTextModal(found.x, found.y, found);
            }
        }
    });
}

// === НАВИГАЦИЯ ===
function initNavigation() {
    document.addEventListener('keydown', function (e) {
        const isInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName);
        if (e.key === 'Delete' && !isInput) {
            if (state.selectedPanelIndex >= 0 && state.editingPanelIndex < 0) {
                state.panelStates.splice(state.selectedPanelIndex, 1); state.selectedPanelIndex = -1;
                renderAll(); saveHistory(); updateCounts(); showToast('Панель удалена');
            } else if (state.layers.length > 1) {
                const layer = state.layers.find(l => l.id === state.activeLayerId);
                if (confirm('Удалить слой "' + (layer?.name || '') + '"?')) {
                    state.layers = state.layers.filter(l => l.id !== state.activeLayerId);
                    state.activeLayerId = state.layers[state.layers.length - 1].id;
                    renderAll(); saveHistory(); updateCounts(); showToast('Слой удалён');
                }
            }
        }
        if (e.key === 'Escape' && state.editingPanelIndex >= 0 && !isInput) { state.editingPanelIndex = -1; renderAll(); showToast('Раскадровка'); }
        if (!e.ctrlKey && !e.metaKey && !isInput) {
            if (e.key === 'b' || e.key === 'и') selectTool('brush');
            if (e.key === 'e' || e.key === 'у') selectTool('eraser');
            if (e.key === 'p' || e.key === 'з') selectTool('panel');
            if (e.key === 't' || e.key === 'е') selectTool('text');
            if (e.key === 'd' || e.key === 'в') {
                const layer = state.layers.find(l => l.id === state.activeLayerId);
                if (layer && (layer.lines.length > 0 || (layer.texts && layer.texts.length > 0))) {
                    if (confirm('Очистить слой "' + layer.name + '"?')) {
                        layer.lines = []; layer.texts = [];
                        renderAll(); saveHistory(); showToast('Слой очищен');
                    }
                } else showToast('Слой уже пуст');
            }
        }
        if (e.ctrlKey && (e.key === '=' || e.key === '+')) { e.preventDefault(); applyZoom(state.currentZoom + 0.2); }
        if (e.ctrlKey && e.key === '-') { e.preventDefault(); applyZoom(state.currentZoom - 0.2); }
        if (e.ctrlKey && e.key === '0') { e.preventDefault(); konva.stage.position({x:0,y:0}); applyZoom(1); }
        if (e.ctrlKey && e.key === 'a' && !isInput) { e.preventDefault(); showToast('Выделить всё — в разработке (v4.0)'); }
        if (e.ctrlKey && e.key === 'c' && !isInput) { e.preventDefault(); showToast('Копировать — в разработке (v4.0)'); }
        if (e.ctrlKey && e.key === 'v' && !isInput) { e.preventDefault(); showToast('Вставить — в разработке (v4.0)'); }
    });
}
function selectTool(tool) {
    const btn = document.querySelector('.tool-btn[data-tool="' + tool + '"]');
    if (btn) btn.click();
}

// === ШАБЛОНЫ ===
function initTemplates() {
    function applyTemplate(coords) {
        state.panelStates = []; state.editingPanelIndex = -1;
        coords.forEach(c => state.panelStates.push(makePanelState(c[0], c[1], c[2], c[3], state.currentColor)));
        renderAll(); saveHistory(); updateCounts();
    }
    const dd = document.getElementById('templateDropdown');
    safeAddListener('template1Btn', 'click', () => { applyTemplate([[50,50,state.CANVAS_W-100,state.CANVAS_H-100]]); showToast('Шаблон: одна панель'); if(dd) dd.style.display='none'; });
    safeAddListener('template2Btn', 'click', () => { const w=(state.CANVAS_W-150)/2; applyTemplate([[50,50,w,state.CANVAS_H-100],[state.CANVAS_W/2+50,50,w,state.CANVAS_H-100]]); showToast('Шаблон: две панели'); if(dd) dd.style.display='none'; });
    safeAddListener('template4Btn', 'click', () => { const w=(state.CANVAS_W-150)/2,h=(state.CANVAS_H-150)/2; applyTemplate([[50,50,w,h],[state.CANVAS_W/2+50,50,w,h],[50,state.CANVAS_H/2+50,w,h],[state.CANVAS_W/2+50,state.CANVAS_H/2+50,w,h]]); showToast('Шаблон: сетка 2x2'); if(dd) dd.style.display='none'; });
    safeAddListener('template9Btn', 'click', () => { const w=(state.CANVAS_W-200)/3,h=(state.CANVAS_H-200)/3,c=[]; for(let r=0;r<3;r++)for(let q=0;q<3;q++)c.push([50+q*(w+25),50+r*(h+25),w,h]); applyTemplate(c); showToast('Шаблон: сетка 3x3'); if(dd) dd.style.display='none'; });

    const templateBtn = document.getElementById('templateBtn');
    if (templateBtn && dd) {
        templateBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            if (dd.style.display === 'none' || dd.style.display === '') {
                const rect = templateBtn.getBoundingClientRect();
                dd.style.position = 'fixed'; dd.style.left = (rect.right + 8) + 'px'; dd.style.top = rect.top + 'px';
                dd.style.display = 'flex'; dd.style.zIndex = '999999';
            } else dd.style.display = 'none';
        });
        document.addEventListener('click', function (e) {
            if (!e.target.closest('#templateBtn') && !e.target.closest('#templateDropdown')) dd.style.display = 'none';
        });
    }
}

// === ПРОЕКТНЫЕ КНОПКИ ===
function initProjectActions() {
    suverFileInput = document.createElement('input');
    suverFileInput.type = 'file'; suverFileInput.accept = '.suver'; suverFileInput.style.display = 'none';
    document.body.appendChild(suverFileInput);
    safeAddListener('loadProjectBtn', 'click', () => {
        if (confirm('Загрузить проект? Текущий прогресс будет заменён.')) suverFileInput.click();
    });
    suverFileInput.addEventListener('change', function (e) {
        if (e.target.files.length > 0) { importFromSuver(e.target.files[0]); suverFileInput.value = ''; }
    });
}

// === ШЕРИНГ ===
function initSharing() {
    safeAddListener('shareVkBtn', 'click', function () {
        const n = document.getElementById('projectName').value || 'Мой комикс';
        savePNG();
        window.open('https://vk.com/share.php?url=' + encodeURIComponent('https://suver.pro') + '&title=' + encodeURIComponent(n + ' — комикс в Suver Pro'), '_blank', 'width=600,height=400');
        showToast('PNG сохранён. Прикрепи в ВК');
    });
    safeAddListener('shareTgBtn', 'click', function () {
        const n = document.getElementById('projectName').value || 'Мой комикс';
        savePNG();
        window.open('https://t.me/share/url?url=' + encodeURIComponent('https://suver.pro') + '&text=' + encodeURIComponent(n + ' — комикс в Suver Pro'), '_blank', 'width=600,height=400');
        showToast('PNG сохранён. Прикрепи в ТГ');
    });
    safeAddListener('shareNativeBtn', 'click', async function () {
        const n = document.getElementById('projectName').value || 'Мой комикс';
        try {
            const blob = await (await fetch(konva.stage.toDataURL({ pixelRatio: 2 }))).blob();
            const file = new File([blob], n + '.png', { type: 'image/png' });
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: n, text: 'Комикс в Suver Pro' });
                showToast('Меню публикации открыто');
            } else { savePNG(); showToast('Файл сохранён. Прикрепи вручную'); }
        } catch (e) { savePNG(); showToast('Файл сохранён. Прикрепи вручную'); }
    });
}

// === МЕНЮ ===
function initMenuIntegration() {
    initMenu({
        onAction: function (action) {
            switch (action) {
                case 'new-project': newProject(); break;
                case 'open-suver': const lb = document.getElementById('loadProjectBtn'); if(lb) lb.click(); break;
                case 'save-suver': exportToSuver(); break;
                case 'export-png': savePNG(); break;
                case 'clear-canvas': clearCanvas(); break;
                case 'undo': undo(); break;
                case 'redo': redo(); break;
                case 'fullscreen': toggleFullscreen(); break;
                case 'hotkeys': showHotkeys(); break;
                case 'about': showAbout(); break;
                case 'select-all': showToast('Выделить всё — в разработке (v4.0)'); break;
                case 'copy': showToast('Копировать — в разработке (v4.0)'); break;
                case 'paste': showToast('Вставить — в разработке (v4.0)'); break;
            }
        }
    });
    document.addEventListener('keydown', function (e) {
        if (e.ctrlKey && e.key === 'n') { e.preventDefault(); newProject(); }
        if (e.ctrlKey && e.key === 'o') { e.preventDefault(); const lb = document.getElementById('loadProjectBtn'); if(lb) lb.click(); }
        if (e.ctrlKey && e.key === 's') { e.preventDefault(); if (e.shiftKey) savePNG(); else exportToSuver(); }
    });
}

// === ЗАПУСК ===
function boot() {
    try {
        initKonva();
        initColorPicker();
        initHistoryShortcuts();
        setHistoryCallbacks({ renderAll, saveToLocalStorage });
        document.addEventListener('saveHistory', saveHistory);
        document.addEventListener('colorChanged', updateToolInfo);

        refreshIcons();

        initDrawing();
        initPanels();
        initZoom();
        initToolbar();
        initThickness();
        initLayerButtons();
        initTextModal(); // Новое модальное окно
        initTextTool();  // Обновлённый текстовый инструмент
        initNavigation();
        initTemplates();
        initProjectActions();
        initSharing();
        initMenuIntegration();

        updateCanvasSize();
        window.addEventListener('resize', updateCanvasSize);

        const loaded = loadFromLocalStorage();
        if (loaded) showToast('Проект восстановлен');
        else saveHistory();
        renderAll();
        updateCounts();
        updateToolInfo();
        updateCanvasInfo();
        updateZoomUI();
        refreshIcons();

        if (document.fonts && document.fonts.load) {
            document.fonts.load('24px "Anime Ace"').then(function () {
                console.log('Шрифт Anime Ace загружен, перерисовываем');
                renderAll();
            }).catch(function (err) {
                console.warn('Anime Ace не загрузился:', err);
            });
        }

        setTimeout(refreshIcons, 100);
        setTimeout(refreshIcons, 500);

        console.log('Suver Pro Editor v3.4 (text-modal + text-layer) loaded');
    } catch (err) {
        console.error('Критическая ошибка при запуске:', err);
    }
}

if (typeof Konva === 'undefined') console.error('Konva не загружен!');
else boot();