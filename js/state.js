/*
 * Файл: js/state.js
 * Назначение: Единый стор приложения Suver Pro v3.3.2
 */

export const MAX_HISTORY = 50;
export const STORAGE_KEY = 'suverpro_project';
export const STORAGE_VERSION = 2;
export const PRESETS = ['#000000', '#ffffff', '#808080', '#feca57', '#ff6b6b', '#48dbfb', '#1dd1a1', '#f368e0'];
export const MAX_RECENT = 8;

export const state = {
    CANVAS_W: window.innerWidth - 350,
    CANVAS_H: window.innerHeight - 90,

    currentTool: 'brush',
    currentColor: '#000000',
    currentThickness: 2,
    brushThickness: 2,
    eraserThickness: 10,
    panelThickness: 3,
    textFontSize: 24,

    isDrawing: false,
    currentLine: null,
    activePanel: null,

    panelStates: [],
    selectedPanelIndex: -1,
    editingPanelIndex: -1,

    layers: [
        { id: 1, name: 'Рисунок', type: 'drawing', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] },
        { id: 2, name: 'Текст', type: 'text', visible: true, opacity: 100, blendMode: 'source-over', locked: false, lines: [], texts: [] }
    ],
    activeLayerId: 1,
    nextLayerId: 3,
    nextLayerNum: 3,

    history: [],
    historyStep: -1,

    currentHue: 0, currentSat: 0, currentLight: 0,
    recentColors: [],

    currentZoom: 1,
    isPanning: false,
    panStart: { x: 0, y: 0 },
    stageStart: { x: 0, y: 0 },

    isDraggingPanel: false, dragPanelIndex: -1, dragOffsetX: 0, dragOffsetY: 0,
    isResizingPanel: false, resizePanelIndex: -1,
    resizeStartX: 0, resizeStartY: 0, resizeStartW: 0, resizeStartH: 0,
    resizeStartPX: 0, resizeStartPY: 0, resizeHandleCorner: null,
    isCreatingPanel: false, createStart: null, createPreview: null,

    thicknessInput: null, thicknessVal: null,
};

export const konva = {
    stage: null,
    backgroundLayer: null,
    panelLayer: null,
    drawingLayer: null,
    uiLayer: null,
    bgRect: null,
};