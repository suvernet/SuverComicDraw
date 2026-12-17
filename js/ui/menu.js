/*
 * Файл: js/ui/menu.js
 * Назначение: Гибридное верхнее меню (Файл / Правка / Вид / Справка)
 * с выпадающими списками и модалками.
 */

const MENU_DEFS = {
    file: [
        { label: 'Новый проект', action: 'new-project', shortcut: 'Ctrl+N' },
        { label: 'Открыть .suver', action: 'open-suver', shortcut: 'Ctrl+O' },
        { label: 'Сохранить .suver', action: 'save-suver', shortcut: 'Ctrl+S' },
        { label: 'Экспорт PNG', action: 'export-png', shortcut: 'Ctrl+Shift+S' },
        { sep: true },
        { label: 'Очистить холст', action: 'clear-canvas' },
    ],
    edit: [
        { label: 'Отменить', action: 'undo', shortcut: 'Ctrl+Z' },
        { label: 'Повторить', action: 'redo', shortcut: 'Ctrl+Y' },
        { sep: true },
        { label: 'Выделить всё', action: 'select-all', shortcut: 'Ctrl+A', disabled: true },
        { label: 'Копировать', action: 'copy', shortcut: 'Ctrl+C', disabled: true },
        { label: 'Вставить', action: 'paste', shortcut: 'Ctrl+V', disabled: true },
        { sep: true },
        { label: 'Очистить холст', action: 'clear-canvas' },
    ],
    view: [
        { label: 'Полный экран', action: 'fullscreen', shortcut: 'F11' },
    ],
    help: [
        { label: 'Горячие клавиши', action: 'hotkeys' },
        { label: 'О Suver Pro', action: 'about' },
    ],
};

let onAction = null;

export function initMenu(callbacks) {
    onAction = callbacks.onAction;
    const menuBar = document.getElementById('menuBar');
    if (!menuBar) return;

    const items = menuBar.querySelectorAll('.menu-item');
    let openDropdown = null;

    function closeAll() {
        if (openDropdown) { openDropdown.remove(); openDropdown = null; }
        items.forEach(i => i.classList.remove('open'));
    }

    function openMenu(item) {
        closeAll();
        const key = item.dataset.menu;
        const def = MENU_DEFS[key];
        if (!def) return;

        const dd = document.createElement('div');
        dd.className = 'dropdown show';
        def.forEach(entry => {
            if (entry.sep) {
                const s = document.createElement('div');
                s.className = 'dropdown-sep';
                dd.appendChild(s);
                return;
            }
            const btn = document.createElement('button');
            btn.className = 'dropdown-item';
            if (entry.disabled) btn.style.opacity = '0.4';
            btn.innerHTML = '<span>' + entry.label + '</span>' +
                (entry.shortcut ? '<span class="shortcut">' + entry.shortcut + '</span>' : '');
            btn.addEventListener('click', function () {
                closeAll();
                if (onAction && !entry.disabled) onAction(entry.action);
            });
            dd.appendChild(btn);
        });

        document.body.appendChild(dd);
        const rect = item.getBoundingClientRect();
        dd.style.left = rect.left + 'px';
        dd.style.top = (rect.bottom + 4) + 'px';
        openDropdown = dd;
        item.classList.add('open');
    }

    items.forEach(item => {
        item.addEventListener('click', function (e) {
            e.stopPropagation();
            if (item.classList.contains('open')) closeAll();
            else openMenu(item);
        });
        item.addEventListener('mouseenter', function () {
            if (openDropdown) openMenu(item);
        });
    });

    document.addEventListener('click', closeAll);
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') closeAll();
    });
}

export function showModal(title, bodyHtml) {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
        '<div class="modal">' +
            '<h3>' + title + '</h3>' +
            bodyHtml +
            '<button class="modal-close">Закрыть</button>' +
        '</div>';
    document.body.appendChild(overlay);
    overlay.querySelector('.modal-close').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', function (e) {
        if (e.target === overlay) overlay.remove();
    });
}

export function showHotkeys() {
    showModal('Горячие клавиши',
        '<ul>' +
        '<li><kbd>B</kbd> — Кисть</li>' +
        '<li><kbd>E</kbd> — Ластик</li>' +
        '<li><kbd>P</kbd> — Панель</li>' +
        '<li><kbd>T</kbd> — Текст</li>' +
        '<li><kbd>Ctrl</kbd>+<kbd>Z</kbd> — Отменить</li>' +
        '<li><kbd>Ctrl</kbd>+<kbd>Y</kbd> — Повторить</li>' +
        '<li><kbd>Ctrl</kbd>+<kbd>колесо</kbd> — Зум</li>' +
        '<li><kbd>Средняя кнопка</kbd> — Панорамирование</li>' +
        '<li><kbd>Delete</kbd> — Удалить панель</li>' +
        '<li><kbd>Esc</kbd> — Назад к раскадровке</li>' +
        '</ul>');
}

export function showAbout() {
    showModal('О Suver Pro',
        '<p><b style="color:var(--amber)">Suver Pro</b> — студия комиксов в твоём браузере.</p>' +
        '<p>Рисуй, раскадровывай и публикуй комиксы в ВК/ТГ в один клик.</p>' +
        '<p style="margin-top:1rem;color:var(--muted)">Версия 3.3 · <a href="https://suver.pro" target="_blank" style="color:var(--amber)">suver.pro</a></p>');
}