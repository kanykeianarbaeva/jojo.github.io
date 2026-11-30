/* =========================================================
   JoJo: your motivation — скрипт
   Шаг 3: задачи (добавить, отметить, удалить), подсказка, сохранение.
   Шаг 4: стадии яйца, финал, окно «New round?».
   Шаг 5: заметки (добавить, удалить, сохранить).
   Шаг 6: анимации (смена и покачивание яйца, плавный финал, появление задач).
   Шаг 7: переключатель светлой и тёмной темы с сохранением выбора.
   ========================================================= */


/* ===== Настройки ===== */
const STORAGE_KEY = 'jojo-state';
const THEME_KEY = 'jojo-theme';
const MIN_TASKS = 4;          // минимум задач, чтобы яйцо начало меняться
const MAX_TASK_LENGTH = 80;   // совпадает с maxlength в index.html
const MAX_NOTE_LENGTH = 120;  // совпадает с maxlength у заметок в index.html
const LAST_EGG_STAGE = 3;     // egg-0 ... egg-3

// Тайминг финала (в миллисекундах)
const FINALE_PAUSE = 1200;    // пауза: успеть увидеть последнюю перечёркнутую задачу и цыплёнка
const FINALE_FRAME = 2300;    // сколько показывается каждый из двух кадров
const FINALE_FADE = 600;      // плавное появление/исчезание финала (как в style.css)

const EGG_ALTS = [
  'A whole egg',
  'An egg with a small crack',
  'An egg with big cracks',
  'JoJo the chick hatching from the egg',
];


/* ===== Элементы страницы ===== */
const taskList = document.getElementById('task-list');
const taskTemplate = document.getElementById('task-template');
const taskHint = document.getElementById('task-hint');
const taskForm = document.getElementById('task-form');
const taskOpenBtn = document.getElementById('task-open');
const taskFields = document.getElementById('task-fields');
const taskInput = document.getElementById('task-input');
const noteList = document.getElementById('note-list');
const noteTemplate = document.getElementById('note-template');
const noteForm = document.getElementById('note-form');
const noteOpenBtn = document.getElementById('note-open');
const noteFields = document.getElementById('note-fields');
const noteInput = document.getElementById('note-input');
const eggImg = document.getElementById('egg-img');
const eggCard = document.querySelector('.egg-card');
const finale = document.getElementById('finale');
const roundDialog = document.getElementById('round-dialog');
const roundYesBtn = document.getElementById('round-yes');
const roundNoBtn = document.getElementById('round-no');
const appParts = document.querySelectorAll('.header, .board'); // «замораживаем» на время финала
const themeButtons = {
  light: document.getElementById('theme-light'),
  dark: document.getElementById('theme-dark'),
};
const themeColorMeta = document.querySelector('meta[name="theme-color"]');


/* ===== Состояние: задачи, стадия яйца и заметки ===== */
let state = loadState();
let shownStage = state.stage; // какая стадия сейчас показана (нужна, чтобы понять, выросло яйцо или нет)

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Достаём сохранённое. Если данных нет или они повреждены — начинаем с чистого листа
function loadState() {
  const fresh = { tasks: [], stage: 0, notes: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || !Array.isArray(saved.tasks)) return fresh;

    const tasks = saved.tasks
      .filter((t) => t && typeof t.text === 'string' && t.text.trim() !== '')
      .map((t) => ({
        id: typeof t.id === 'string' ? t.id : makeId(),
        text: t.text.slice(0, MAX_TASK_LENGTH),
        done: t.done === true,
      }));
    const stage = Number.isInteger(saved.stage)
      ? Math.min(Math.max(saved.stage, 0), LAST_EGG_STAGE)
      : 0;

    // Заметки: старые сохранения без заметок тоже читаем
    const notes = (Array.isArray(saved.notes) ? saved.notes : [])
      .filter((n) => n && typeof n.text === 'string' && n.text.trim() !== '')
      .map((n) => ({
        id: typeof n.id === 'string' ? n.id : makeId(),
        text: n.text.slice(0, MAX_NOTE_LENGTH),
      }));

    return { tasks, stage, notes };
  } catch {
    return fresh;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Хранилище недоступно (например, приватный режим): работаем без сохранения
  }
}


/* ===== Отрисовка ===== */
function setDone(li, done) {
  li.classList.toggle('is-done', done);
  li.querySelector('.task__text').setAttribute('aria-pressed', String(done));
}

// Делаем строку списка из шаблона #task-template
function createTaskElement(task) {
  const li = taskTemplate.content.firstElementChild.cloneNode(true);
  li.dataset.id = task.id;
  li.querySelector('.task__label').textContent = task.text; // textContent — безопасно для любого текста
  setDone(li, task.done);
  return li;
}

function renderTasks() {
  taskList.replaceChildren(...state.tasks.map(createTaskElement));
}

// Делаем строку заметки из шаблона #note-template
function createNoteElement(note) {
  const li = noteTemplate.content.firstElementChild.cloneNode(true);
  li.dataset.id = note.id;
  li.querySelector('.note__text').textContent = note.text;
  return li;
}

function renderNotes() {
  noteList.replaceChildren(...state.notes.map(createNoteElement));
}

// Подсказка под списком: считает, сколько задач ещё не хватает
function renderHint() {
  const missing = MIN_TASKS - state.tasks.length;
  if (missing <= 0) {
    taskHint.hidden = true;
    return;
  }
  taskHint.hidden = false;
  taskHint.textContent =
    missing === MIN_TASKS
      ? `Add ${MIN_TASKS} tasks to wake JoJo up`
      : `Add ${missing} more ${missing === 1 ? 'task' : 'tasks'} to wake JoJo up`;
}

// Если у человека в системе включено «уменьшить движение», анимации не запускаем
const motionReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Перезапуск CSS-анимации: класс снимается, браузер «перезагружает» элемент, класс ставится снова
function playClass(element, className) {
  element.classList.remove('is-wobble', 'is-hatch');
  void element.offsetWidth;
  element.classList.add(className);
  element.addEventListener('animationend', () => element.classList.remove(className), { once: true });
}

// animate = true — когда яйцо меняется из-за действия пользователя (а не при загрузке страницы)
function renderEgg({ animate = false } = {}) {
  const src = `images/egg-${state.stage}.webp`;
  const changed = eggImg.getAttribute('src') !== src;

  if (changed && animate && !motionReduced()) {
    // Старая картинка остаётся поверх и плавно растворяется, под ней уже новая
    const old = eggImg.cloneNode();
    old.removeAttribute('id');
    old.classList.add('egg-card__img--old');
    old.alt = '';
    old.setAttribute('aria-hidden', 'true');
    eggCard.append(old);
    setTimeout(() => old.remove(), 800);

    // Покачивание, когда яйцо растёт; подпрыгивание, когда вылупился цыплёнок
    const grew = state.stage > shownStage;
    if (state.stage === LAST_EGG_STAGE && grew) playClass(eggCard, 'is-hatch');
    else if (grew) playClass(eggCard, 'is-wobble');
  }

  if (changed) eggImg.setAttribute('src', src);
  eggImg.alt = EGG_ALTS[state.stage];
  shownStage = state.stage;
}

/* ===== Стадия яйца ===== */
function allDone() {
  return state.tasks.length >= MIN_TASKS && state.tasks.every((t) => t.done);
}

// Яйцо растёт вместе с долей выполненных задач и никогда не уменьшается в течение раунда.
// Стадии 0, 1, 2 делят прогресс на три равные части; цыплёнок (стадия 3) вылупляется,
// только когда выполнена ПОСЛЕДНЯЯ задача, и сразу после этого начинается финал.
// Пока задач меньше MIN_TASKS, яйцо не меняется; когда задач станет 4, оно «подтянется».
function updateStage() {
  const total = state.tasks.length;
  if (total < MIN_TASKS) return;

  const done = state.tasks.filter((t) => t.done).length;
  const computed = done === total
    ? LAST_EGG_STAGE
    : Math.floor((done * (LAST_EGG_STAGE)) / total);
  state.stage = Math.max(state.stage, computed);
}

// Вызываем после любого изменения списка.
// canFinish = true только когда пользователь сам отметил задачу выполненной
function afterChange({ canFinish = false } = {}) {
  updateStage();
  saveState();
  renderHint();
  renderEgg({ animate: true });
  if (canFinish && allDone()) playFinale();
}


/* ===== Заметки: удаление ===== */
noteList.addEventListener('click', (event) => {
  const deleteBtn = event.target.closest('.note__delete');
  if (!deleteBtn) return;

  const li = deleteBtn.closest('.note');
  state.notes = state.notes.filter((n) => n.id !== li.dataset.id);

  // Если удаляли с клавиатуры, переносим фокус на соседнюю заметку, чтобы он не потерялся
  const neighbour = li.nextElementSibling || li.previousElementSibling;
  li.remove();
  if (event.detail === 0) {
    (neighbour ? neighbour.querySelector('.note__delete') : noteOpenBtn).focus();
  }

  saveState();
});


/* ===== Финал и новый раунд ===== */
let finaleRunning = false;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function setFinaleLock(locked) {
  appParts.forEach((part) => { part.inert = locked; });
}

async function playFinale() {
  if (finaleRunning) return;
  finaleRunning = true;
  setFinaleLock(true);
  if (document.activeElement) document.activeElement.blur();

  await wait(FINALE_PAUSE);

  finale.hidden = false;
  void finale.offsetWidth;            // даём браузеру отрисовать слой, чтобы он появился плавно
  finale.classList.add('is-visible');
  finale.dataset.frame = '1';
  await wait(FINALE_FRAME);
  finale.dataset.frame = '2';
  await wait(FINALE_FRAME);

  // Новый раунд готовим за закрытым экраном, потом финал плавно исчезает
  startNewRound();
  finale.classList.remove('is-visible');
  await wait(FINALE_FADE);

  finale.hidden = true;
  delete finale.dataset.frame;
  setFinaleLock(false);
  finaleRunning = false;
  taskOpenBtn.focus();
}

// Чистый список и целое яйцо. Заметки не трогаем: они живут между раундами
function startNewRound() {
  state.tasks = [];
  state.stage = 0;
  saveState();
  renderTasks();
  renderHint();
  renderEgg();
}

// Страницу обновили, когда все задачи уже выполнены: без анимации спрашиваем про новый раунд
function askNewRound() {
  state.stage = LAST_EGG_STAGE;
  renderEgg();
  if (typeof roundDialog.showModal === 'function' && !roundDialog.open) roundDialog.showModal();
}

roundYesBtn.addEventListener('click', () => {
  roundDialog.close();
  startNewRound();
  taskOpenBtn.focus();
});

roundNoBtn.addEventListener('click', () => {
  roundDialog.close();
  taskAdder.open();
});


/* ===== Поля добавления: «Create new task...» и «+» у заметок ===== */
// Одна и та же логика для обоих полей: кнопка открывает поле ввода, Enter или стрелка отправляют
function createAdder({ form, openBtn, fields, input, onAdd }) {
  // На короткое время включаем класс, по которому CSS плавно «превращает» кнопку в поле и обратно
  let switchTimer;
  function animateSwitch() {
    form.classList.add('is-switching');
    clearTimeout(switchTimer);
    switchTimer = setTimeout(() => form.classList.remove('is-switching'), 450);
  }

  function open() {
    animateSwitch();
    form.classList.add('is-open');
    openBtn.hidden = true;
    fields.hidden = false;
    input.focus();
  }

  function close({ restoreFocus = false } = {}) {
    animateSwitch();
    form.classList.remove('is-open');
    fields.hidden = true;
    openBtn.hidden = false;
    input.value = '';
    if (restoreFocus) openBtn.focus();
  }

  openBtn.addEventListener('click', open);

  // Отправка: кнопкой со стрелкой или клавишей Enter
  form.addEventListener('submit', (event) => {
    event.preventDefault();

    const text = input.value.replace(/\s+/g, ' ').trim();
    if (text === '') {
      input.focus();
      return;
    }

    onAdd(text);

    // Поле остаётся открытым, чтобы можно было быстро добавить несколько штук подряд
    input.value = '';
    input.focus();
  });

  // Escape закрывает поле
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close({ restoreFocus: true });
  });

  // Если клик ушёл мимо поля и в нём ничего не напечатано — возвращаем кнопку
  form.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!form.contains(document.activeElement) && input.value.trim() === '') close();
    }, 0);
  });

  return { open, close };
}

// Новая строка мягко появляется
function markNew(li) {
  li.classList.add('is-new');
  li.addEventListener('animationend', () => li.classList.remove('is-new'), { once: true });
}

const taskAdder = createAdder({
  form: taskForm,
  openBtn: taskOpenBtn,
  fields: taskFields,
  input: taskInput,
  onAdd(text) {
    const task = { id: makeId(), text: text.slice(0, MAX_TASK_LENGTH), done: false };
    state.tasks.push(task);
    const li = createTaskElement(task);
    markNew(li);
    taskList.append(li);
    taskList.scrollTop = taskList.scrollHeight;
    afterChange();
  },
});

const noteAdder = createAdder({
  form: noteForm,
  openBtn: noteOpenBtn,
  fields: noteFields,
  input: noteInput,
  onAdd(text) {
    const note = { id: makeId(), text: text.slice(0, MAX_NOTE_LENGTH) };
    state.notes.push(note);
    const li = createNoteElement(note);
    markNew(li);
    noteList.append(li);
    noteList.scrollTop = noteList.scrollHeight;
    saveState();
  },
});


/* ===== Клики по задаче: отметить или удалить ===== */
taskList.addEventListener('click', (event) => {
  const li = event.target.closest('.task');
  if (!li) return;

  const task = state.tasks.find((t) => t.id === li.dataset.id);
  if (!task) return;

  if (event.target.closest('.task__delete')) {
    deleteTask(task, li, event.detail === 0);
  } else if (event.target.closest('.task__text')) {
    task.done = !task.done;
    setDone(li, task.done);
    afterChange({ canFinish: task.done });
  }
});

function deleteTask(task, li, byKeyboard) {
  state.tasks = state.tasks.filter((t) => t.id !== task.id);

  // Если удаляли с клавиатуры, переносим фокус на соседнюю задачу, чтобы он не потерялся
  const neighbour = li.nextElementSibling || li.previousElementSibling;
  li.remove();
  if (byKeyboard) {
    const target = neighbour ? neighbour.querySelector('.task__text') : taskOpenBtn;
    target.focus();
  }

  afterChange();
}


/* ===== Тема: светлая и тёмная ===== */
// Цвет полосы браузера на телефоне (совпадает с цветом шапки)
const THEME_COLORS = { light: '#FFD8B5', dark: '#B7C6D9' };

// Показываем выбранную тему: атрибут на <html> переключает цвета в style.css
function applyTheme(theme, { save = false, fade = false } = {}) {
  const root = document.documentElement;

  // На время переключения включаем плавное изменение цветов (если не отключены анимации)
  if (fade && !motionReduced()) {
    root.classList.add('theme-fade');
    setTimeout(() => root.classList.remove('theme-fade'), 450);
  }

  root.dataset.theme = theme;
  for (const [name, button] of Object.entries(themeButtons)) {
    button.setAttribute('aria-pressed', String(name === theme));
  }
  if (themeColorMeta) themeColorMeta.setAttribute('content', THEME_COLORS[theme]);

  if (save) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Хранилище недоступно: тема работает, но не запоминается
    }
  }
}

themeButtons.light.addEventListener('click', () => applyTheme('light', { save: true, fade: true }));
themeButtons.dark.addEventListener('click', () => applyTheme('dark', { save: true, fade: true }));


/* ===== Запуск ===== */
// Тему уже выставил маленький скрипт в <head>; здесь только синхронизируем кнопки
applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

// Загружаем картинки заранее, чтобы яйцо не мигало при смене стадии
for (let i = 0; i <= LAST_EGG_STAGE; i++) new Image().src = `images/egg-${i}.webp`;

updateStage();
renderNotes();
renderTasks();
renderHint();
renderEgg();
if (allDone()) askNewRound();
