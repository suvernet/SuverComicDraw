/*
 * Файл: js/history.js
 * Назначение: Undo/Redo — полный клон состояния, до MAX_HISTORY шагов.
 * v3.3 — не зависит от кнопок в DOM (кнопки убраны в меню "Правка").
 */
import { state, MAX_HISTORY } from './state.js';
import { cloneState } from './utils.js';
import { showToast } from './ui/toast.js';

let _renderAll = null;
let _saveToLocalStorage = null;

export function setHistoryCallbacks(callbacks) {
    _renderAll = callbacks.renderAll;
    _saveToLocalStorage = callbacks.saveToLocalStorage;
}

export function saveHistory() {
    state.historyStep++;
    state.history = state.history.slice(0, state.historyStep);
    state.history.push(cloneState());
    if (state.history.length > MAX_HISTORY) {
        state.history.shift();
        state.historyStep--;
    }
    if (_saveToLocalStorage) _saveToLocalStorage();
}

function restoreFromHistory() {
    const s = state.history[state.historyStep];
    state.panelStates = JSON.parse(JSON.stringify(s.panels));
    state.layers = JSON.parse(JSON.stringify(s.layers));
    state.activeLayerId = s.activeLayerId;
    if (_renderAll) _renderAll();
}

export function undo() {
    if (state.historyStep > 0) {
        state.historyStep--;
        restoreFromHistory();
        showToast('Отменено');
    } else {
        showToast('Нечего отменять');
    }
}

export function redo() {
    if (state.historyStep < state.history.length - 1) {
        state.historyStep++;
        restoreFromHistory();
        showToast('Повторено');
    } else {
        showToast('Нечего повторять');
    }
}

export function initHistoryShortcuts() {
    // Только горячие клавиши — без привязки к кнопкам
    document.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
            e.preventDefault();
            undo();
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
            e.preventDefault();
            redo();
        }
    });
}