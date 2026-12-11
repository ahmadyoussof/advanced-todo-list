document.addEventListener('DOMContentLoaded', () => {
  const STORAGE_KEY = 'advanced_todo_tasks_v1';
  const THEME_KEY = 'advanced_todo_theme';
  const PENDING_DELETIONS_KEY = `${STORAGE_KEY}_pending_deletions`;
  const RECENTLY_DELETED_KEY = `${STORAGE_KEY}_recently_deleted`;
  const SOUND_SETTINGS_KEY = 'advanced_todo_sound_settings_v1';
  const UNDO_DURATION_MS = 5000;

  const taskInput = document.getElementById('taskInput');
  const categorySelect = document.getElementById('categorySelect');
  const prioritySelect = document.getElementById('prioritySelect');
  const dueDateInput = document.getElementById('dueDateInput');
  const addTaskBtn = document.getElementById('addTaskBtn');
  const taskList = document.getElementById('taskList');
  const searchInput = document.getElementById('searchInput');
  const filterBtns = document.querySelectorAll('.filter-btn');
  const themeToggle = document.getElementById('themeToggle');
  const settingsToggle = document.getElementById('settingsToggle');
  const totalCount = document.getElementById('totalCount');
  const completedCount = document.getElementById('completedCount');
  const pendingCount = document.getElementById('pendingCount');
  const progressBar = document.getElementById('progressBar');
  const progressText = document.getElementById('progressText');

  let tasks = loadTasks();
  let pendingDeletions = loadPendingDeletions();
  let recentlyDeleted = loadRecentlyDeleted();
  let currentFilter = 'all';
  const undoTimers = new Map();
  const undoToasts = new Map();
  const undoToastContainer = document.createElement('div');
  undoToastContainer.className = 'undo-toast-container';
  undoToastContainer.setAttribute('aria-live', 'polite');
  undoToastContainer.setAttribute('aria-relevant', 'additions removals');
  document.body.appendChild(undoToastContainer);

  function loadTasks() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (error) {
      console.error('Error loading tasks:', error);
      return [];
    }
  }

  function saveTasks() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  }

  function loadPendingDeletions() {
    try {
      const saved = localStorage.getItem(PENDING_DELETIONS_KEY);
      if (!saved) return [];

      const records = JSON.parse(saved);
      if (!Array.isArray(records)) {
        throw new TypeError('Pending deletions must be an array.');
      }

      const now = Date.now();
      const validRecords = records.filter(record =>
        record &&
        typeof record.undoId === 'string' &&
        record.task &&
        Number.isFinite(Number(record.task.id)) &&
        Number.isInteger(record.index) &&
        Number.isFinite(record.expiresAt) &&
        record.expiresAt > now &&
        !tasks.some(task => task.id === record.task.id)
      );

      if (validRecords.length !== records.length) {
        localStorage.setItem(PENDING_DELETIONS_KEY, JSON.stringify(validRecords));
      }

      return validRecords;
    } catch (error) {
      console.error('Error loading pending deletions:', error);
      return [];
    }
  }

  function savePendingDeletions() {
    localStorage.setItem(PENDING_DELETIONS_KEY, JSON.stringify(pendingDeletions));
  }

  function loadRecentlyDeleted() {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENTLY_DELETED_KEY));
      return Array.isArray(saved)
        ? saved.filter(record =>
            record &&
            record.task &&
            Number.isFinite(Number(record.task.id))
          )
        : [];
    } catch (error) {
      console.error('Error loading recently deleted tasks:', error);
      return [];
    }
  }

  function saveRecentlyDeleted() {
    localStorage.setItem(RECENTLY_DELETED_KEY, JSON.stringify(recentlyDeleted));
  }

  function addToRecentlyDeleted(task) {
    if (recentlyDeleted.some(record => record.task.id === task.id)) return;
    recentlyDeleted.unshift({
      deletedId: `${Date.now()}-${Math.random()}`,
      task,
      deletedAt: new Date().toISOString(),
    });
    saveRecentlyDeleted();
  }

  function removeFromRecentlyDeleted(taskId) {
    recentlyDeleted = recentlyDeleted.filter(
      record => record.task.id !== Number(taskId)
    );
    saveRecentlyDeleted();
  }

  const popAudio = new Audio(
    new URL('./pop.mp3', document.baseURI).href
  );
  popAudio.preload = 'auto';
  popAudio.volume = 1;

  const deleteAudio = new Audio(
    new URL('./remove sound.wav', document.baseURI).href
  );
  deleteAudio.preload = 'auto';
  deleteAudio.volume = 0.8;

  let soundSettings = loadSoundSettings();
  let soundMuteTimer = null;
  let settingsMenu = null;

  function loadSoundSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(SOUND_SETTINGS_KEY));
      if (!saved || typeof saved.muted !== 'boolean') {
        return { muted: false, expiresAt: null };
      }

      if (saved.muted && saved.expiresAt !== null) {
        const expiresAt = Number(saved.expiresAt);
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
          return { muted: false, expiresAt: null };
        }
        return { muted: true, expiresAt };
      }

      return saved.muted
        ? { muted: true, expiresAt: null }
        : { muted: false, expiresAt: null };
    } catch (error) {
      return { muted: false, expiresAt: null };
    }
  }

  function saveSoundSettings() {
    localStorage.setItem(SOUND_SETTINGS_KEY, JSON.stringify(soundSettings));
  }

  function isSoundMuted() {
    if (soundSettings.muted && soundSettings.expiresAt !== null) {
      if (Date.now() >= soundSettings.expiresAt) {
        soundSettings = { muted: false, expiresAt: null };
        saveSoundSettings();
        updateSoundStatus();
      }
    }
    return soundSettings.muted;
  }

  function playSiteSound(audio, label) {
    if (isSoundMuted()) return;

    try {
      audio.currentTime = 0;
      audio.play().catch(error => {
        console.error(`Unable to play ${label}:`, error);
      });
    } catch (error) {
      console.error(`Unable to play ${label}:`, error);
    }
  }

  function playPopSound() {
    playSiteSound(popAudio, 'pop.mp3');
  }

  function playDeleteSound() {
    playSiteSound(deleteAudio, 'remove sound.wav');
  }

  function formatMuteRemaining() {
    if (!soundSettings.muted) return '';
    if (soundSettings.expiresAt === null) return 'Muted until manually unmuted';

    const remainingMs = Math.max(0, soundSettings.expiresAt - Date.now());
    if (remainingMs === 0) return '';

    const totalSeconds = Math.ceil(remainingMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `Muted · ${hours}h ${minutes}m ${seconds}s remaining`;
    }
    if (minutes > 0) {
      return `Muted · ${minutes}m ${seconds}s remaining`;
    }
    return `Muted · ${seconds}s remaining`;
  }

  function updateSoundStatus() {
    if (!settingsMenu) return;

    const status = settingsMenu.querySelector('.sound-status');
    const unmuteButton = settingsMenu.querySelector('.unmute-sounds-button');
    const remaining = formatMuteRemaining();

    if (soundSettings.muted) {
      status.textContent = remaining;
      status.classList.add('muted');
      unmuteButton.hidden = false;
    } else {
      status.textContent = 'Sound On';
      status.classList.remove('muted');
      unmuteButton.hidden = true;
    }
  }

  function scheduleMuteExpiry() {
    if (soundMuteTimer) window.clearTimeout(soundMuteTimer);
    soundMuteTimer = null;

    if (!soundSettings.muted || soundSettings.expiresAt === null) {
      updateSoundStatus();
      return;
    }

    const remaining = Math.max(0, soundSettings.expiresAt - Date.now());
    soundMuteTimer = window.setTimeout(() => {
      soundSettings = { muted: false, expiresAt: null };
      saveSoundSettings();
      updateSoundStatus();
    }, remaining);
  }

  function createSettingsMenu() {
    const menu = document.createElement('div');
    menu.className = 'settings-menu';
    menu.id = 'settingsMenu';
    menu.hidden = true;
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'Settings');

    menu.innerHTML = `
      <div class="settings-header">
        <h2>Settings</h2>
        <button type="button" class="settings-close" aria-label="Close settings">×</button>
      </div>
      <div class="settings-main-view">
        <button type="button" class="settings-category-button" data-settings-view="sound">
          <span class="settings-category-icon" aria-hidden="true">🔊</span>
          <span>Sound Settings</span>
          <span class="settings-category-arrow" aria-hidden="true">›</span>
        </button>
        <button type="button" class="settings-category-button" data-settings-view="recently-deleted">
          <span class="settings-category-icon" aria-hidden="true">🗑️</span>
          <span>Recently Deleted</span>
          <span class="settings-category-arrow" aria-hidden="true">›</span>
        </button>
      </div>
      <div class="settings-subview" data-settings-subview="sound" hidden>
        <button type="button" class="settings-back-button">‹ Back to Settings</button>
        <div class="settings-section">
          <h3>Sound Settings</h3>
          <div class="sound-status-row">
            <span class="sound-status">Sound On</span>
          </div>
          <label class="mute-duration-label" for="muteDuration">Mute duration</label>
          <select id="muteDuration" class="mute-duration-select">
            <option value="15">15 Minutes</option>
            <option value="30">30 Minutes</option>
            <option value="60">1 Hour</option>
            <option value="120">2 Hours</option>
            <option value="custom">Custom Duration</option>
            <option value="manual">Until Manually Unmuted</option>
          </select>
          <div class="custom-duration-wrap">
            <label class="mute-duration-label" for="customMuteDuration">Custom duration (minutes)</label>
            <input id="customMuteDuration" class="custom-duration-input" type="number" min="1" max="525600" step="1" inputmode="numeric">
            <span class="custom-duration-error" aria-live="polite"></span>
          </div>
          <div class="settings-actions">
            <button type="button" class="unmute-sounds-button" hidden>Unmute Sounds</button>
            <button type="button" class="mute-sounds-button">Mute Sounds</button>
          </div>
        </div>
      </div>
      <div class="settings-subview" data-settings-subview="recently-deleted" hidden>
        <button type="button" class="settings-back-button">‹ Back to Settings</button>
        <div class="settings-section recently-deleted-section">
          <h3>Recently Deleted</h3>
          <div class="recently-deleted-list"></div>
        </div>
      </div>
    `;

    document.body.appendChild(menu);
    settingsMenu = menu;

    const closeButton = menu.querySelector('.settings-close');
    const mainView = menu.querySelector('.settings-main-view');
    const soundView = menu.querySelector('[data-settings-subview="sound"]');
    const recentlyDeletedView = menu.querySelector('[data-settings-subview="recently-deleted"]');
    const soundCategoryButton = menu.querySelector('[data-settings-view="sound"]');
    const recentlyDeletedCategoryButton = menu.querySelector('[data-settings-view="recently-deleted"]');
    const backButtons = menu.querySelectorAll('.settings-back-button');
    const durationSelect = menu.querySelector('#muteDuration');
    const customWrap = menu.querySelector('.custom-duration-wrap');
    const customInput = menu.querySelector('#customMuteDuration');
    const customError = menu.querySelector('.custom-duration-error');
    const muteButton = menu.querySelector('.mute-sounds-button');
    const unmuteButton = menu.querySelector('.unmute-sounds-button');

    closeButton.addEventListener('click', closeSettingsMenu);

    soundCategoryButton.addEventListener('click', () => {
      mainView.hidden = true;
      soundView.hidden = false;
      menu.querySelector('.settings-header h2').textContent = 'Sound Settings';
    });

    recentlyDeletedCategoryButton.addEventListener('click', () => {
      mainView.hidden = true;
      recentlyDeletedView.hidden = false;
      menu.querySelector('.settings-header h2').textContent = 'Recently Deleted';
      renderRecentlyDeleted();
    });

    backButtons.forEach(button => {
      button.addEventListener('click', () => {
        soundView.hidden = true;
        recentlyDeletedView.hidden = true;
        mainView.hidden = false;
        menu.querySelector('.settings-header h2').textContent = 'Settings';
      });
    });

    durationSelect.addEventListener('change', () => {
      customWrap.classList.toggle('visible', durationSelect.value === 'custom');
      customError.textContent = '';
    });

    muteButton.addEventListener('click', () => {
      let expiresAt = null;

      if (durationSelect.value === 'custom') {
        const customMinutes = Number(customInput.value);
        if (
          !Number.isInteger(customMinutes) ||
          customMinutes < 1 ||
          customMinutes > 525600
        ) {
          customError.textContent = 'Enter a whole number between 1 and 525600 minutes.';
          customInput.focus();
          return;
        }
        expiresAt = Date.now() + customMinutes * 60000;
      } else if (durationSelect.value !== 'manual') {
        expiresAt = Date.now() + Number(durationSelect.value) * 60000;
      }

      customError.textContent = '';
      soundSettings = { muted: true, expiresAt };
      saveSoundSettings();
      scheduleMuteExpiry();
      updateSoundStatus();
    });

    unmuteButton.addEventListener('click', () => {
      soundSettings = { muted: false, expiresAt: null };
      saveSoundSettings();
      scheduleMuteExpiry();
      updateSoundStatus();
    });

    updateSoundStatus();
  }

  function renderRecentlyDeleted() {
    if (!settingsMenu) return;

    const list = settingsMenu.querySelector('.recently-deleted-list');
    if (!list) return;

    if (!recentlyDeleted.length) {
      list.innerHTML = '<p class="recently-deleted-empty">Recently Deleted is empty.</p>';
      return;
    }

    list.innerHTML = recentlyDeleted.map(record => {
      const task = record.task;
      const dueDate = task.dueDate
        ? escapeHtml(formatDate(task.dueDate))
        : 'No due date';

      return `
        <div class="recently-deleted-item" data-deleted-id="${escapeHtml(record.deletedId)}">
          <div class="recently-deleted-info">
            <strong>${escapeHtml(task.text)}</strong>
            <span>${dueDate}</span>
            <span class="badge badge-${escapeHtml(task.priority)}">${escapeHtml(String(task.priority).toUpperCase())}</span>
          </div>
          <div class="recently-deleted-actions">
            <button type="button" class="recently-deleted-restore" data-task-id="${escapeHtml(task.id)}">Restore</button>
            <button type="button" class="recently-deleted-permanent" data-task-id="${escapeHtml(task.id)}">Delete Permanently</button>
          </div>
        </div>
      `;
    }).join('');

    list.querySelectorAll('.recently-deleted-restore').forEach(button => {
      button.addEventListener('click', () => {
        const taskId = Number(button.dataset.taskId);
        restoreRecentlyDeletedTask(taskId);
      });
    });

    list.querySelectorAll('.recently-deleted-permanent').forEach(button => {
      button.addEventListener('click', () => {
        const taskId = Number(button.dataset.taskId);
        const record = recentlyDeleted.find(item => item.task.id === taskId);
        if (!record) return;
        if (!window.confirm('Are you sure you want to permanently delete this task?')) return;

        const pendingRecord = pendingDeletions.find(item => item.task.id === taskId);
        if (pendingRecord) {
          pendingDeletions = pendingDeletions.filter(item => item.task.id !== taskId);
          window.clearTimeout(undoTimers.get(pendingRecord.undoId));
          undoTimers.delete(pendingRecord.undoId);
          removeUndoToast(pendingRecord.undoId);
          savePendingDeletions();
        }

        recentlyDeleted = recentlyDeleted.filter(item => item.task.id !== taskId);
        saveRecentlyDeleted();
        renderRecentlyDeleted();
      });
    });
  }

  function restoreRecentlyDeletedTask(taskId) {
    const record = recentlyDeleted.find(item => item.task.id === taskId);
    if (!record) return;

    const pendingRecord = pendingDeletions.find(item => item.task.id === taskId);
    if (pendingRecord) {
      pendingDeletions = pendingDeletions.filter(item => item.task.id !== taskId);
      window.clearTimeout(undoTimers.get(pendingRecord.undoId));
      undoTimers.delete(pendingRecord.undoId);
      removeUndoToast(pendingRecord.undoId);
      savePendingDeletions();
    }

    let restoredTask = { ...record.task };
    if (tasks.some(task => task.id === restoredTask.id)) {
      restoredTask = { ...restoredTask, id: generateTaskId() };
    }

    tasks.push(restoredTask);
    recentlyDeleted = recentlyDeleted.filter(item => item.task.id !== taskId);
    saveTasks();
    saveRecentlyDeleted();
    updateUI();
    renderRecentlyDeleted();
  }

  function openSettingsMenu() {
    if (!settingsMenu) createSettingsMenu();
    settingsMenu.hidden = false;
    settingsToggle.setAttribute('aria-expanded', 'true');
  }

  function closeSettingsMenu() {
    if (!settingsMenu) return;
    const mainView = settingsMenu.querySelector('.settings-main-view');
    const soundView = settingsMenu.querySelector('[data-settings-subview="sound"]');
    const recentlyDeletedView = settingsMenu.querySelector('[data-settings-subview="recently-deleted"]');
    if (mainView && soundView && recentlyDeletedView) {
      mainView.hidden = false;
      soundView.hidden = true;
      recentlyDeletedView.hidden = true;
      settingsMenu.querySelector('.settings-header h2').textContent = 'Settings';
    }
    settingsMenu.hidden = true;
    settingsToggle.setAttribute('aria-expanded', 'false');
  }

  function generateTaskId() {
    return Date.now() + Math.random() * 1000;
  }

  function getLocalDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatDate(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString + 'T00:00:00');
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  }

  function sortTasks(items) {
    return [...items].sort((a, b) => {
      if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);

      const priorityOrder = { high: 0, medium: 1, low: 2 };
      const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
      if (priorityDiff !== 0) return priorityDiff;

      if (!a.dueDate && !b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;

      return new Date(a.dueDate) - new Date(b.dueDate);
    });
  }

  function normalizeTaskText(value) {
    return String(value)
      .normalize('NFKC')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function hasDuplicateTask(text) {
    const normalizedText = normalizeTaskText(text);
    return tasks.some(task => normalizeTaskText(task.text) === normalizedText);
  }

  function confirmDuplicateTask(text) {
    return window.confirm(
      `A task with the name "${text}" already exists.\n\nDo you want to create a duplicate?`
    );
  }

  function applyTheme(theme) {
    document.body.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    themeToggle.textContent = theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
  }

  function loadTheme() {
    const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
    applyTheme(savedTheme);
  }

  function saveTheme(theme) {
    localStorage.setItem(THEME_KEY, theme);
  }

  function updateStats() {
    const complete = tasks.filter(task => task.completed).length;
    const pending = tasks.length - complete;

    totalCount.textContent = tasks.length;
    completedCount.textContent = complete;
    pendingCount.textContent = pending;
  }

  function updateProgress() {
    if (!tasks.length) {
      progressBar.style.width = '0%';
      progressText.textContent = '0%';
      return;
    }

    const complete = tasks.filter(task => task.completed).length;
    const percent = Math.round((complete / tasks.length) * 100);

    progressBar.style.width = `${percent}%`;
    progressText.textContent = `${percent}%`;
  }

  function getFilteredTasks() {
    const searchTerm = searchInput.value.trim().toLowerCase();

    return sortTasks(
      tasks.filter(task => {
        const matchesSearch =
          !searchTerm ||
          task.text.toLowerCase().includes(searchTerm) ||
          task.category.toLowerCase().includes(searchTerm);

        const today = getLocalDateString();

        let matchesFilter = true;

        if (currentFilter === 'active') matchesFilter = !task.completed;
        if (currentFilter === 'completed') matchesFilter = task.completed;
        if (currentFilter === 'today') matchesFilter = task.dueDate === today;
        if (currentFilter === 'all') matchesFilter = true;

        return matchesSearch && matchesFilter;
      })
    );
  }

  function renderTasks() {
    const filteredTasks = getFilteredTasks();

    if (!filteredTasks.length) {
      taskList.innerHTML = `
        <div class="empty-state">
          No tasks found. Add a new task to get started.
        </div>
      `;
      return;
    }

    taskList.innerHTML = filteredTasks
      .map(
        task => `
          <div class="task-item ${task.completed ? 'completed' : ''}">
            <div class="task-left">
              <button class="checkbox" data-action="toggle" data-id="${task.id}">
                ${task.completed ? '✓' : ''}
              </button>

              <div class="task-info">
                <div class="task-text">${escapeHtml(task.text)}</div>
                <div class="task-meta">
                  <span class="badge badge-category">${escapeHtml(task.category)}</span>
                  <span class="badge badge-${task.priority}">${task.priority.toUpperCase()}</span>
                  ${task.dueDate ? `<span class="date-text">📅 ${escapeHtml(formatDate(task.dueDate))}</span>` : ''}
                </div>
              </div>
            </div>

            <div class="task-actions">
              <button class="action-btn edit" data-action="edit" data-id="${task.id}" title="Edit">✏️</button>
              <button class="action-btn delete" data-action="delete" data-id="${task.id}" title="Delete">🗑️</button>
            </div>
          </div>
        `
      )
      .join('');
  }

  function updateUI() {
    updateStats();
    updateProgress();
    renderTasks();
  }

  function findActiveNeighborIndex(taskId, direction, visitedIds) {
    if (taskId === null || taskId === undefined || visitedIds.has(taskId)) return -1;

    const activeIndex = tasks.findIndex(task => task.id === taskId);
    if (activeIndex !== -1) return activeIndex;

    visitedIds.add(taskId);
    const pending = pendingDeletions.find(record => record.task.id === taskId);
    if (!pending) return -1;

    const nextTaskId = direction === 'next' ? pending.nextId : pending.previousId;
    return findActiveNeighborIndex(nextTaskId, direction, visitedIds);
  }

  function getRestoredTaskIndex(record) {
    const visitedIds = new Set([record.task.id]);
    const nextIndex = findActiveNeighborIndex(record.nextId, 'next', visitedIds);
    if (nextIndex !== -1) return nextIndex;

    const previousIndex = findActiveNeighborIndex(
      record.previousId,
      'previous',
      new Set([record.task.id])
    );
    if (previousIndex !== -1) return previousIndex + 1;

    return Math.max(0, Math.min(record.index, tasks.length));
  }

  function removeUndoToast(undoId) {
    const toast = undoToasts.get(undoId);
    if (toast) {
      if (toast.classList.contains('undo-toast-leaving')) return;

      toast.classList.add('undo-toast-leaving');
      window.setTimeout(() => toast.remove(), 150);
      undoToasts.delete(undoId);
    }
  }

  function showUndoToast(record) {
    if (undoToasts.has(record.undoId)) return;

    const toast = document.createElement('div');
    toast.className = 'undo-toast';
    toast.setAttribute('role', 'status');

    const message = document.createElement('span');
    message.textContent = 'Task deleted';

    const undoButton = document.createElement('button');
    undoButton.type = 'button';
    undoButton.className = 'undo-toast-button';
    undoButton.textContent = 'Undo';
    undoButton.setAttribute('aria-label', 'Undo task deletion');
    undoButton.addEventListener('click', () => undoDelete(record.undoId));

    toast.append(message, undoButton);
    undoToastContainer.appendChild(toast);
    undoToasts.set(record.undoId, toast);
  }

  function scheduleDeletionExpiry(record) {
    const existingTimer = undoTimers.get(record.undoId);
    if (existingTimer) window.clearTimeout(existingTimer);

    const timer = window.setTimeout(
      () => finalizeDeletion(record.undoId),
      Math.max(0, record.expiresAt - Date.now())
    );
    undoTimers.set(record.undoId, timer);
  }

  function finalizeDeletion(undoId) {
    const record = pendingDeletions.find(item => item.undoId === undoId);
    if (!record) return;

    const remaining = record.expiresAt - Date.now();
    if (remaining > 0) {
      scheduleDeletionExpiry(record);
      return;
    }

    pendingDeletions = pendingDeletions.filter(item => item.undoId !== undoId);
    window.clearTimeout(undoTimers.get(undoId));
    undoTimers.delete(undoId);
    removeUndoToast(undoId);
    savePendingDeletions();
  }

  function undoDelete(undoId) {
    const record = pendingDeletions.find(item => item.undoId === undoId);
    if (!record) return;

    if (Date.now() >= record.expiresAt) {
      finalizeDeletion(undoId);
      return;
    }

    if (tasks.some(task => task.id === record.task.id)) {
      finalizeDeletion(undoId);
      return;
    }

    const restoreIndex = getRestoredTaskIndex(record);
    tasks.splice(restoreIndex, 0, record.task);
    pendingDeletions = pendingDeletions.filter(item => item.undoId !== undoId);
    removeFromRecentlyDeleted(record.task.id);
    window.clearTimeout(undoTimers.get(undoId));
    undoTimers.delete(undoId);
    removeUndoToast(undoId);
    saveTasks();
    savePendingDeletions();
    updateUI();
  }

  function restorePendingDeletions() {
    pendingDeletions.forEach(record => {
      showUndoToast(record);
      scheduleDeletionExpiry(record);
    });
  }

  function addTask() {
    const text = taskInput.value.trim();
    if (!text) {
      taskInput.focus();
      return;
    }

    if (hasDuplicateTask(text) && !confirmDuplicateTask(text)) {
      taskInput.focus();
      return;
    }

    const newTask = {
      id: generateTaskId(),
      text,
      category: categorySelect.value,
      priority: prioritySelect.value,
      dueDate: dueDateInput.value,
      completed: false,
      createdAt: new Date().toISOString(),
    };

    tasks.push(newTask);
    saveTasks();
    playPopSound(); // تشغيل الصوت عند الإضافة

    taskInput.value = '';
    categorySelect.value = 'General';
    prioritySelect.value = 'medium';
    dueDateInput.value = '';
    updateUI();
  }

  function toggleTask(id) {
    tasks = tasks.map(task =>
      task.id === Number(id) ? { ...task, completed: !task.completed } : task
    );
    saveTasks();
    playPopSound(); // تشغيل الصوت عند إتمام المهمة

    updateUI();
  }

  function deleteTask(id) {
    const taskIndex = tasks.findIndex(item => item.id === Number(id));
    if (taskIndex === -1) return;
    const task = tasks[taskIndex];

    const confirmed = window.confirm(
      'Are you sure you want to delete this task?'
    );

    if (!confirmed) return;

    const visibleItems = [...taskList.querySelectorAll('.task-item')];

    const anchor = visibleItems.find(item => {
      return Number(item.querySelector('[data-id]')?.dataset.id) !== Number(id)
        && item.getBoundingClientRect().top >= 0;
    });

    const oldTop = anchor?.getBoundingClientRect().top;

    const record = {
      undoId: `${Date.now()}-${Math.random()}`,
      task,
      index: taskIndex,
      previousId: tasks[taskIndex - 1]?.id ?? null,
      nextId: tasks[taskIndex + 1]?.id ?? null,
      expiresAt: Date.now() + UNDO_DURATION_MS,
    };

    tasks = tasks.filter(item => item.id !== Number(id));
    pendingDeletions.push(record);
    addToRecentlyDeleted(task);
    saveTasks();
    savePendingDeletions();
    playDeleteSound();
    updateUI();
    showUndoToast(record);
    scheduleDeletionExpiry(record);

    if (anchor && oldTop !== undefined) {
      const anchorId = anchor.querySelector('[data-id]')?.dataset.id;

      requestAnimationFrame(() => {
        const newAnchor = [...taskList.querySelectorAll('.task-item')]
          .find(item => {
            return item.querySelector('[data-id]')?.dataset.id === anchorId;
          });

        if (newAnchor) {
          const newTop = newAnchor.getBoundingClientRect().top;
          window.scrollBy(0, newTop - oldTop);
        }
      });
    }
  }

  function editTask(id) {
    const task = tasks.find(item => item.id === Number(id));
    if (!task) return;

    const overlay = document.createElement('div');
    overlay.className = 'edit-modal-overlay';

    const dialog = document.createElement('div');
    dialog.className = 'edit-modal';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'editTaskTitle');

    dialog.innerHTML = `
      <h2 id="editTaskTitle">Edit Task</h2>
      <form class="edit-task-form">
        <label>
          <span>Task Name</span>
          <input id="editTaskName" type="text" maxlength="120" required>
        </label>
        <label>
          <span>Due Date</span>
          <input id="editTaskDueDate" type="date">
        </label>
        <label>
          <span>Priority</span>
          <select id="editTaskPriority">
            <option value="low">Low Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="high">High Priority</option>
          </select>
        </label>
        <div class="edit-modal-actions">
          <button type="button" class="edit-modal-cancel">Cancel</button>
          <button type="submit" class="edit-modal-save">Save</button>
        </div>
      </form>
    `;

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    const form = dialog.querySelector('.edit-task-form');
    const nameInput = dialog.querySelector('#editTaskName');
    const dueDateInput = dialog.querySelector('#editTaskDueDate');
    const priorityInput = dialog.querySelector('#editTaskPriority');
    const cancelButton = dialog.querySelector('.edit-modal-cancel');

    nameInput.value = task.text;
    dueDateInput.value = task.dueDate || '';
    priorityInput.value = task.priority;

    function closeEditModal() {
      overlay.remove();
    }

    cancelButton.addEventListener('click', closeEditModal);
    overlay.addEventListener('click', event => {
      if (event.target === overlay) closeEditModal();
    });

    function handleModalKeydown(event) {
      if (event.key === 'Escape') {
        closeEditModal();
        document.removeEventListener('keydown', handleModalKeydown);
      }
    }
    document.addEventListener('keydown', handleModalKeydown);

    form.addEventListener('submit', event => {
      event.preventDefault();

      const cleaned = nameInput.value.trim();
      if (!cleaned) {
        nameInput.focus();
        return;
      }

      tasks = tasks.map(item =>
        item.id === Number(id)
          ? {
              ...item,
              text: cleaned,
              dueDate: dueDateInput.value,
              priority: priorityInput.value,
            }
          : item
      );

      saveTasks();
      updateUI();
      closeEditModal();
      document.removeEventListener('keydown', handleModalKeydown);
    });

    nameInput.focus();
    nameInput.select();
  }

  addTaskBtn.addEventListener('click', addTask);

  taskInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') addTask();
  });

  searchInput.addEventListener('input', () => {
    renderTasks();
  });

  filterBtns.forEach(button => {
    button.addEventListener('click', () => {
      filterBtns.forEach(btn => btn.classList.remove('active'));
      button.classList.add('active');
      currentFilter = button.dataset.filter || 'all';
      renderTasks();
    });
  });

  taskList.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;

    const { action, id } = button.dataset;

    if (action === 'toggle') toggleTask(id);
    if (action === 'edit') editTask(id);
    if (action === 'delete') {
      event.preventDefault();
      event.stopPropagation();
      deleteTask(id);
    }
  });

  themeToggle.addEventListener('click', () => {
    const currentTheme = document.body.getAttribute('data-theme') || 'light';
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';

    applyTheme(nextTheme);
    saveTheme(nextTheme);
  });

  settingsToggle.addEventListener('click', () => {
    if (settingsMenu && !settingsMenu.hidden) {
      closeSettingsMenu();
    } else {
      openSettingsMenu();
    }
  });

  document.addEventListener('click', event => {
    if (
      settingsMenu &&
      !settingsMenu.hidden &&
      !settingsMenu.contains(event.target) &&
      !settingsToggle.contains(event.target)
    ) {
      closeSettingsMenu();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && settingsMenu && !settingsMenu.hidden) {
      closeSettingsMenu();
    }
  });

  loadTheme();
  createSettingsMenu();
  closeSettingsMenu();
  isSoundMuted();
  scheduleMuteExpiry();
  window.setInterval(() => {
    if (isSoundMuted()) updateSoundStatus();
  }, 1000);
  updateUI();
  restorePendingDeletions();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    isSoundMuted();
    scheduleMuteExpiry();
    pendingDeletions.forEach(record => {
      if (Date.now() >= record.expiresAt) finalizeDeletion(record.undoId);
    });
  });
});
