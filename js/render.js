/*
 * Файл: js/render.js
 * Назначение: Отрисовка панелей, линий, текста (с bold/italic), слоёв (GIMP-стиль).
 * v3.4 — фикс двойного клика, курсор-указатель на тексте.
 */
import { state, konva } from './state.js';
import { getCanvasCoords } from './utils.js';

function refreshIcons() {
    if (window.lucide && window.lucide.createIcons) {
        try { window.lucide.createIcons(); } catch (e) {}
    }
}

export function renderAll() {
    if (!konva.panelLayer || !konva.drawingLayer || !konva.uiLayer) return;
    konva.panelLayer.destroyChildren();
    konva.drawingLayer.destroyChildren();
    konva.uiLayer.destroyChildren();

    if (state.editingPanelIndex >= 0) {
        renderEditingMode();
    } else {
        renderOverviewMode();
    }

    konva.panelLayer.draw();
    konva.drawingLayer.draw();
    konva.uiLayer.draw();
    renderLayersUI();
    updateBackButton();
    updateLayerControls();
}

function renderOverviewMode() {
    state.panelStates.forEach(function (st) {
        const group = new Konva.Group({ x: st.x, y: st.y });
        group.add(new Konva.Rect({ width: st.w, height: st.h, fill: '#ffffff' }));
        group.add(new Konva.Rect({
            width: st.w, height: st.h,
            stroke: st.color, strokeWidth: 3, fill: 'transparent',
        }));
        konva.panelLayer.add(group);
    });

    state.layers.forEach(function (layer) {
        if (!layer.visible) return;
        const layerGroup = new Konva.Group({
            globalCompositeOperation: layer.blendMode || 'source-over',
            opacity: (layer.opacity !== undefined ? layer.opacity : 100) / 100,
        });

        layer.lines.forEach(function (ln) {
            if (ln.panelIndex !== null && ln.panelIndex >= 0 && ln.panelIndex < state.panelStates.length) {
                const panel = state.panelStates[ln.panelIndex];
                const lineGroup = new Konva.Group({
                    clipFunc: function (ctx) {
                        ctx.beginPath();
                        ctx.rect(panel.x, panel.y, panel.w, panel.h);
                    },
                });
                lineGroup.add(new Konva.Line({
                    points: ln.points, stroke: ln.stroke, strokeWidth: ln.strokeWidth,
                    lineCap: 'round', lineJoin: 'round',
                }));
                layerGroup.add(lineGroup);
            } else {
                layerGroup.add(new Konva.Line({
                    points: ln.points, stroke: ln.stroke, strokeWidth: ln.strokeWidth,
                    lineCap: 'round', lineJoin: 'round',
                }));
            }
        });

        if (layer.texts && layer.texts.length > 0) {
            layer.texts.forEach(function (txt) {
                // Собираем стиль шрифта
                let fontStyle = '';
                if (txt.bold) fontStyle += 'bold ';
                if (txt.italic) fontStyle += 'italic';
                fontStyle = fontStyle.trim() || 'normal';

                const konvaText = new Konva.Text({
                    x: txt.x,
                    y: txt.y,
                    text: txt.content,
                    fontSize: txt.fontSize || 24,
                    fontFamily: txt.fontFamily || 'Anime Ace',
                    fontStyle: fontStyle,
                    fill: txt.color || '#000000',
                    draggable: true,
                    name: 'text-object',
                });
                konvaText.setAttr('textId', txt.id);
                konvaText.setAttr('layerId', layer.id);

                // Курсор-указатель при наведении
                konvaText.on('mouseenter', function () {
                    konva.stage.container().style.cursor = 'pointer';
                });
                konvaText.on('mouseleave', function () {
                    konva.stage.container().style.cursor = state.currentTool === 'panel' ? 'crosshair' : 'default';
                });

                // Двойной клик для редактирования (ИСПРАВЛЕНО)
                konvaText.on('dblclick dbltap', function (e) {
                    e.cancelBubble = true;
                    if (window.openTextModal) {
                        window.openTextModal(txt.x, txt.y, txt);
                    }
                });

                // Перетаскивание
                konvaText.on('dragend', function () {
                    txt.x = konvaText.x();
                    txt.y = konvaText.y();
                    document.dispatchEvent(new CustomEvent('saveHistory'));
                });

                layerGroup.add(konvaText);
            });
        }

        konva.drawingLayer.add(layerGroup);
    });

    renderPanelHandles();
}

function renderEditingMode() {
    const p = state.panelStates[state.editingPanelIndex];
    if (!p) { state.editingPanelIndex = -1; renderAll(); return; }

    const padding = 60;
    const scale = Math.min((state.CANVAS_W - padding * 2) / p.w, (state.CANVAS_H - padding * 2) / p.h);
    const offsetX = (state.CANVAS_W - p.w * scale) / 2;
    const offsetY = (state.CANVAS_H - p.h * scale) / 2;

    const group = new Konva.Group({ x: offsetX, y: offsetY, scaleX: scale, scaleY: scale });
    group.add(new Konva.Rect({ width: p.w, height: p.h, fill: '#ffffff' }));
    group.add(new Konva.Rect({
        width: p.w, height: p.h,
        stroke: p.color, strokeWidth: 4 / scale, fill: 'transparent',
    }));
    konva.panelLayer.add(group);

    state.layers.forEach(function (layer) {
        if (!layer.visible) return;
        const layerGroup = new Konva.Group({
            x: offsetX, y: offsetY, scaleX: scale, scaleY: scale,
            globalCompositeOperation: layer.blendMode || 'source-over',
            opacity: (layer.opacity !== undefined ? layer.opacity : 100) / 100,
            clipFunc: function (ctx) { ctx.beginPath(); ctx.rect(0, 0, p.w, p.h); },
        });
        layer.lines.forEach(function (ln) {
            if (ln.panelIndex === state.editingPanelIndex) {
                const localPoints = [];
                for (let i = 0; i < ln.points.length; i += 2) {
                    localPoints.push(ln.points[i] - p.x);
                    localPoints.push(ln.points[i + 1] - p.y);
                }
                layerGroup.add(new Konva.Line({
                    points: localPoints, stroke: ln.stroke, strokeWidth: ln.strokeWidth,
                    lineCap: 'round', lineJoin: 'round',
                }));
            }
        });
        if (layer.texts) {
            layer.texts.forEach(function (txt) {
                let fontStyle = '';
                if (txt.bold) fontStyle += 'bold ';
                if (txt.italic) fontStyle += 'italic';
                fontStyle = fontStyle.trim() || 'normal';

                const konvaText = new Konva.Text({
                    x: txt.x - p.x,
                    y: txt.y - p.y,
                    text: txt.content,
                    fontSize: txt.fontSize || 24,
                    fontFamily: txt.fontFamily || 'Anime Ace',
                    fontStyle: fontStyle,
                    fill: txt.color || '#000000',
                    draggable: true,
                    name: 'text-object',
                });
                konvaText.setAttr('textId', txt.id);

                konvaText.on('dblclick dbltap', function (e) {
                    e.cancelBubble = true;
                    if (window.openTextModal) window.openTextModal(txt.x, txt.y, txt);
                });

                konvaText.on('dragend', function () {
                    txt.x = konvaText.x() + p.x;
                    txt.y = konvaText.y() + p.y;
                    document.dispatchEvent(new CustomEvent('saveHistory'));
                });

                layerGroup.add(konvaText);
            });
        }
        konva.drawingLayer.add(layerGroup);
    });
}

function updateBackButton() {
    const btn = document.getElementById('backToOverviewBtn');
    if (btn) btn.style.display = state.editingPanelIndex >= 0 ? 'flex' : 'none';
}

function renderPanelHandles() {
    konva.uiLayer.destroyChildren();
    if (state.selectedPanelIndex < 0 || state.selectedPanelIndex >= state.panelStates.length) return;

    const p = state.panelStates[state.selectedPanelIndex];
    const handleSize = 14;
    const offset = handleSize / 2;

    konva.uiLayer.add(new Konva.Rect({
        x: p.x, y: p.y, width: p.w, height: p.h,
        stroke: '#feca57', strokeWidth: 2, dash: [6, 4],
        fill: 'transparent', listening: false,
    }));

    const corners = [
        { id: 'tl', x: p.x - offset, y: p.y - offset, cursor: 'nwse-resize' },
        { id: 'tr', x: p.x + p.w - offset, y: p.y - offset, cursor: 'nesw-resize' },
        { id: 'bl', x: p.x - offset, y: p.y + p.h - offset, cursor: 'nesw-resize' },
        { id: 'br', x: p.x + p.w - offset, y: p.y + p.h - offset, cursor: 'nwse-resize' },
    ];

    corners.forEach(function(corner) {
        const hitArea = new Konva.Rect({
            x: corner.x - 5, y: corner.y - 5,
            width: handleSize + 10, height: handleSize + 10,
            fill: 'transparent', cursor: corner.cursor,
        });
        const handle = new Konva.Rect({
            x: corner.x, y: corner.y,
            width: handleSize, height: handleSize,
            fill: '#feca57', stroke: '#0a0d18', strokeWidth: 1.5,
            cornerRadius: 2, listening: false,
        });
        const group = new Konva.Group();
        group.add(hitArea); group.add(handle);

        hitArea.on('mousedown touchstart', function(e) {
            e.cancelBubble = true; e.evt.preventDefault();
            const pos = getCanvasCoords();
            state.isResizingPanel = true;
            state.resizePanelIndex = state.selectedPanelIndex;
            state.resizeStartX = pos.x; state.resizeStartY = pos.y;
            state.resizeStartW = p.w; state.resizeStartH = p.h;
            state.resizeStartPX = p.x; state.resizeStartPY = p.y;
            state.resizeHandleCorner = corner.id;
            konva.stage.container().style.cursor = corner.cursor;
        });

        konva.uiLayer.add(group);
    });

    konva.uiLayer.batchDraw();
}

export function renderLayersUI() {
    const list = document.getElementById('layersList');
    if (!list) return;
    list.innerHTML = '';

    for (let i = state.layers.length - 1; i >= 0; i--) {
        const layer = state.layers[i];
        const row = document.createElement('div');
        row.className = 'gimp-layer-row' + (layer.id === state.activeLayerId ? ' active' : '') + (!layer.visible ? ' hidden' : '');
        row.dataset.layerId = layer.id;

        const eyeIcon = layer.visible ? 'eye' : 'eye-off';
        const lockIcon = layer.locked ? 'lock' : 'lock-open';

        row.innerHTML =
            '<button type="button" class="gimp-eye-btn" title="Скрыть/показать слой">' +
                '<i data-lucide="' + eyeIcon + '" style="width:16px;height:16px;"></i>' +
            '</button>' +
            '<button type="button" class="gimp-lock-btn" title="Заблокировать/разблокировать слой">' +
                '<i data-lucide="' + lockIcon + '" style="width:16px;height:16px;"></i>' +
            '</button>' +
            '<span class="gimp-layer-name" title="Двойной клик для переименования">' + layer.name + '</span>';

        row.addEventListener('click', function (ev) {
            if (ev.target.closest('.gimp-eye-btn')) {
                layer.visible = !layer.visible;
                renderAll();
                document.dispatchEvent(new CustomEvent('saveHistory'));
            } else if (ev.target.closest('.gimp-lock-btn')) {
                layer.locked = !layer.locked;
                renderLayersUI();
                document.dispatchEvent(new CustomEvent('saveHistory'));
            } else {
                state.activeLayerId = layer.id;
                const allRows = list.querySelectorAll('.gimp-layer-row');
                allRows.forEach(r => r.classList.remove('active'));
                row.classList.add('active');
                updateLayerControls();
            }
        });

        row.addEventListener('dblclick', function (ev) {
            ev.stopPropagation();
            const nameSpan = row.querySelector('.gimp-layer-name');
            const input = document.createElement('input');
            input.className = 'gimp-layer-name-input';
            input.value = layer.name;
            nameSpan.replaceWith(input);
            input.focus(); input.select();
            function finish() {
                layer.name = input.value.trim() || layer.name;
                renderLayersUI();
            }
            input.addEventListener('blur', finish);
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Enter') input.blur();
                if (e.key === 'Escape') { input.value = layer.name; input.blur(); }
            });
        });

        list.appendChild(row);
    }
    refreshIcons();
}

export function updateLayerControls() {
    const activeLayer = state.layers.find(l => l.id === state.activeLayerId);
    if (!activeLayer) return;

    const blendSelect = document.getElementById('layer-blend-mode-global');
    const opacitySlider = document.getElementById('layer-opacity-slider-global');
    const opacityVal = document.getElementById('layer-opacity-val-global');

    if (blendSelect) blendSelect.value = activeLayer.blendMode || 'source-over';
    if (opacitySlider) opacitySlider.value = activeLayer.opacity !== undefined ? activeLayer.opacity : 100;
    if (opacityVal) opacityVal.value = activeLayer.opacity !== undefined ? activeLayer.opacity : 100;
}

export function applyLayerBlendMode(mode) {
    const layer = state.layers.find(l => l.id === state.activeLayerId);
    if (layer) {
        layer.blendMode = mode;
        konva.drawingLayer.batchDraw();
        document.dispatchEvent(new CustomEvent('saveHistory'));
    }
}

export function applyLayerOpacity(val) {
    const layer = state.layers.find(l => l.id === state.activeLayerId);
    if (layer) {
        layer.opacity = Math.max(0, Math.min(100, parseInt(val, 10) || 0));
        konva.drawingLayer.batchDraw();
    }
}