const CANVAS_W = 1200;
const CANVAS_H = 800;
const MAX_HISTORY = 50;

let currentTool = 'brush';
let currentColor = '#000000';
let currentThickness = 4;
let isDrawing = false;
let lastLine = null;
let history = [];
let historyStep = -1;

const stage = new Konva.Stage({
    container: 'canvas-container',
    width: CANVAS_W,
    height: CANVAS_H,
});

const layer = new Konva.Layer();
stage.add(layer);

saveHistory();

document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentTool = btn.dataset.tool;
        updateProperties();
    });
});

const colorPicker = document.getElementById('colorPicker');
const thickness = document.getElementById('thickness');
const thicknessVal = document.getElementById('thicknessVal');

colorPicker.addEventListener('input', (e) => {
    currentColor = e.target.value;
    updateProperties();
});

thickness.addEventListener('input', (e) => {
    currentThickness = parseInt(e.target.value);
    thicknessVal.textContent = currentThickness;
    updateProperties();
});

stage.on('mousedown touchstart', (e) => {
    if (currentTool !== 'brush' && currentTool !== 'eraser') return;
    isDrawing = true;
    const pos = stage.getPointerPosition();
    lastLine = new Konva.Line({
        stroke: currentTool === 'eraser' ? '#ffffff' : currentColor,
        strokeWidth: currentThickness,
        globalCompositeOperation: currentTool === 'eraser' ? 'destination-out' : 'source-over',
        lineCap: 'round',
        lineJoin: 'round',
        points: [pos.x, pos.y],
    });
    layer.add(lastLine);
});

stage.on('mousemove touchmove', (e) => {
    if (!isDrawing) return;
    const pos = stage.getPointerPosition();
    const newPoints = lastLine.points().concat([pos.x, pos.y]);
    lastLine.points(newPoints);
    layer.batchDraw();
});

stage.on('mouseup touchend', () => {
    if (isDrawing) {
        isDrawing = false;
        saveHistory();
    }
});

function saveHistory() {
    historyStep++;
    history = history.slice(0, historyStep);
    history.push(layer.toJSON());
    if (history.length > MAX_HISTORY) {
        history.shift();
        historyStep--;
    }
    updateUndoRedoButtons();
    updateHistoryCounter();
}

function undo() {
    if (historyStep > 0) {
        historyStep--;
        restoreHistory();
        showToast('Отменено');
    }
}

function redo() {
    if (historyStep < history.length - 1) {
        historyStep++;
        restoreHistory();
        showToast('Повторено');
    }
}

function restoreHistory() {
    layer.destroyChildren();
    const saved = Konva.Node.create(history[historyStep]);
    saved.getChildren().forEach(child => child.moveTo(layer));
    layer.draw();
    updateUndoRedoButtons();
    updateHistoryCounter();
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

document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) {
        e.preventDefault();
        redo();
    }
});

document.getElementById('clearBtn').addEventListener('click', () => {
    if (confirm('Очистить весь холст? Это действие можно отменить.')) {
        layer.destroyChildren();
        layer.draw();
        saveHistory();
        showToast('Холст очищен');
    }
});

function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 1500);
}

document.getElementById('saveBtn').addEventListener('click', () => {
    const dataURL = stage.toDataURL({ pixelRatio: 2 });
    const img = new Image();
    img.onload = () => {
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

document.getElementById('shareBtn').addEventListener('click', () => {
    alert('Скоро: публикация в ВК и ТГ в один клик!\n\nА пока — сохрани PNG и поделись вручную.');
});

let pageCount = 1;
document.getElementById('addPageBtn').addEventListener('click', () => {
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
        text: 'Текст'
    };
    document.getElementById('currentTool').textContent = toolNames[currentTool] || currentTool;
    document.getElementById('currentColor').textContent = currentColor;
    document.getElementById('currentThickness').textContent = currentThickness;
}

console.log('Suver Pro Editor v1.1 loaded');