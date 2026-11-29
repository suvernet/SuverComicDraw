# SuverComicDraw 🎨

Лёгкий кроссплатформенный редактор комиксов, манги и раскадровок на HTML5, CSS3, JavaScript и Tauri.

[![Build & Release](https://github.com/suvernet/SuverComicDraw/actions/workflows/release.yml/badge.svg)](https://github.com/suvernet/SuverComicDraw/actions)

## 📥 Установка


### 🐧 Linux

**Рекомендуемый способ — AppImage (работает на всех дистрибутивах):**

    chmod +x suver-comic-draw_1.0.0_amd64.AppImage
    ./suver-comic-draw_1.0.0_amd64.AppImage

**DEB-пакет (только Ubuntu 22.04):**

    sudo dpkg -i suver-comic-draw_1.0.0_amd64.deb
    sudo apt-get install -f

AppImage работает без установки на Ubuntu 20.04+, Fedora, Arch, openSUSE и др.

> ⚠️ На некоторых системах AppImage требует `libfuse2`:
>
>     sudo apt install libfuse2

### 🪟 Windows

Скачайте `SuverComicDraw_1.0.0_x64-setup.exe` и запустите. Установщик создаст ярлык на рабочем столе и в меню Пуск.

> ⚠️ Windows SmartScreen может предупредить о неподписанном установщике — это нормально для open-source проектов. Нажмите "Подробнее" → "Выполнить в любом случае".

## ⚙️ Системные требования

| ОС | Минимум | Рекомендуется |
|---|---|---|
| Linux | Ubuntu 20.04+, 2 GB RAM | Ubuntu 22.04+, 4 GB RAM |
| Windows | Windows 10 64-bit, 2 GB RAM | Windows 11, 4 GB RAM |

Для графического планшета — поддержка Wacom/Huion через драйверы ОС.

## 🌐 Онлайн-версия

Попробуйте прямо в браузере: [art.suver.ru](https://art.suver.ru)

Работает как PWA — можно установить на рабочий стол без скачивания.

## 🙏 Благодарности

- **Tauri Team** — за лёгкие десктоп-сборки
- **Lucide Icons** — за красивые векторные иконки
- **Clip Studio Paint** — как источник вдохновения

## 📋 Что дальше (v1.1.0)

- [ ] Инструмент "Перо" (векторные кривые Безье)
- [ ] Симметричное рисование (ось X/Y/радиальная)
- [ ] Экспорт в PSD
- [ ] Webtoon-формат (длинная вертикальная лента)
- [ ] Автосохранение каждые 30 секунд
- [ ] Настраиваемые горячие клавиши

## 🐛 Известные проблемы

- На некоторых системах AppImage требует `libfuse2`
- Windows SmartScreen может предупредить о неподписанном установщике

## 📝 Лицензия

MIT License — используйте свободно.

---

Сделано с ❤️ командой **suvernet**.

Если SuverComicDraw помог вам нарисовать комикс — поделитесь результатом в [Issues](https://github.com/suvernet/SuverComicDraw/issues)! 🎨
