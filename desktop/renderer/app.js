// ── State ────────────────────────────────────────────────────────────────────
let currentUser = null;
let cofounder = null;
let attachedFilePath = null;
let renderedMessageIds = new Set();

// ── DOM ──────────────────────────────────────────────────────────────────────
const app = document.getElementById('app');
const messagesEl = document.getElementById('messages');
const emptyState = document.getElementById('emptyState');
const input = document.getElementById('input');
const sendBtn = document.getElementById('sendBtn');
const attachBtn = document.getElementById('attachBtn');
const dropZone = document.getElementById('dropZone');
const fileBadge = document.getElementById('fileBadge');
const fileBadgeName = document.getElementById('fileBadgeName');
const fileBadgeRemove = document.getElementById('fileBadgeRemove');

// ── Init ─────────────────────────────────────────────────────────────────────
async function init() {
  currentUser = await window.colinks.getUser();
  cofounder = await window.colinks.getCofounder();
}
init();

// ── IPC Listeners ────────────────────────────────────────────────────────────
window.colinks.onMessagesUpdated((messages) => {
  renderMessages(messages);
});

window.colinks.onWindowShown(() => {
  // Trigger entrance animation
  app.classList.remove('entering');
  // Force reflow to restart animation
  void app.offsetWidth;
  app.classList.add('entering');
  input.focus();
});

// ── Message Rendering ────────────────────────────────────────────────────────
function renderMessages(messages) {
  if (!messages || messages.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');

  // Group messages by day
  const grouped = {};
  messages.forEach((msg) => {
    const day = msg.day || msg.timestamp.split('T')[0];
    if (!grouped[day]) grouped[day] = [];
    grouped[day].push(msg);
  });

  const days = Object.keys(grouped).sort();
  const fragment = document.createDocumentFragment();

  days.forEach((day) => {
    // Day separator
    const sep = document.createElement('div');
    sep.className = 'day-separator';
    sep.innerHTML = `<span>${formatDay(day)}</span>`;
    fragment.appendChild(sep);

    const dayMessages = grouped[day];
    let prevAuthor = null;

    dayMessages.forEach((msg, i) => {
      const isSelf = msg.author === currentUser;
      const isNewAuthorGroup = msg.author !== prevAuthor;

      const row = document.createElement('div');
      row.className = `message-row ${isSelf ? 'self' : 'other'}`;
      if (isNewAuthorGroup) row.classList.add('gap-before');

      // Author label for other's messages at start of group
      if (!isSelf && isNewAuthorGroup) {
        const authorEl = document.createElement('div');
        authorEl.className = 'message-author';
        authorEl.textContent = capitalize(msg.author);
        row.appendChild(authorEl);
      }

      // Bubble
      const bubble = document.createElement('div');
      bubble.className = 'message-bubble select-text';

      if (msg.type === 'link') {
        bubble.innerHTML = linkify(escapeHtml(msg.content));
      } else if (msg.type === 'code') {
        bubble.innerHTML = `<code>${escapeHtml(msg.content)}</code>`;
      } else {
        bubble.innerHTML = linkify(escapeHtml(msg.content));
      }

      // File attachment indicator
      if (msg.filePath) {
        const fileEl = document.createElement('div');
        fileEl.className = 'message-file';
        fileEl.innerHTML = `
          <svg class="message-file-icon" width="12" height="12" viewBox="0 0 16 16" fill="none">
            <path d="M9 1H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V6L9 1z" stroke="currentColor" stroke-width="1.2" fill="none"/>
            <path d="M9 1v5h5" stroke="currentColor" stroke-width="1.2" fill="none"/>
          </svg>
          <span>${escapeHtml(msg.filePath)}</span>
        `;
        bubble.appendChild(fileEl);
      }

      // Skip animation for already-rendered messages
      if (renderedMessageIds.has(msg.id)) {
        bubble.style.animation = 'none';
      }
      renderedMessageIds.add(msg.id);

      row.appendChild(bubble);

      // Timestamp (shown on hover)
      const timeEl = document.createElement('div');
      timeEl.className = 'message-time';
      timeEl.textContent = formatTime(msg.timestamp);
      row.appendChild(timeEl);

      fragment.appendChild(row);
      prevAuthor = msg.author;
    });
  });

  // Check if user is scrolled to bottom before replacing
  const wasAtBottom =
    messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 40;

  // Clear all children except emptyState
  const children = Array.from(messagesEl.children);
  children.forEach((child) => {
    if (child !== emptyState) messagesEl.removeChild(child);
  });

  messagesEl.appendChild(fragment);

  // Auto-scroll to bottom if was at bottom or first render
  if (wasAtBottom || messagesEl.dataset.firstRender !== 'done') {
    messagesEl.scrollTop = messagesEl.scrollHeight;
    messagesEl.dataset.firstRender = 'done';
  }
}

// ── Input Handling ───────────────────────────────────────────────────────────
// Auto-resize textarea
input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  updateSendButton();
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
  if (e.key === 'Escape') {
    window.colinks.dismiss();
  }
});

// Update send button active state
function updateSendButton() {
  const hasContent = input.value.trim().length > 0 || attachedFilePath;
  sendBtn.classList.toggle('active', hasContent);
}

// ── Send Message ─────────────────────────────────────────────────────────────
let isSending = false;

async function send() {
  const content = input.value.trim();
  if ((!content && !attachedFilePath) || isSending) return;

  isSending = true;
  sendBtn.classList.add('sending');

  const type = detectType(content);

  await window.colinks.sendMessage({
    content,
    type,
    filePath: attachedFilePath,
  });

  // Reset
  input.value = '';
  input.style.height = 'auto';
  attachedFilePath = null;
  updateFileBadge();
  updateSendButton();

  setTimeout(() => {
    sendBtn.classList.remove('sending');
    isSending = false;
  }, 450);
}

sendBtn.addEventListener('click', send);

// ── Sync Button ──────────────────────────────────────────────────────────────
const syncBtn = document.getElementById('syncBtn');
let isSyncing = false;

syncBtn.addEventListener('click', async () => {
  if (isSyncing) return;
  isSyncing = true;
  syncBtn.classList.add('syncing');
  syncBtn.classList.remove('synced');

  await window.colinks.sync();

  syncBtn.classList.remove('syncing');
  syncBtn.classList.add('synced');
  isSyncing = false;

  // Reset green checkmark after 2s
  setTimeout(() => syncBtn.classList.remove('synced'), 2000);
});

// ── Type Detection ───────────────────────────────────────────────────────────
function detectType(content) {
  if (!content) return 'text';
  if (/^https?:\/\/\S+$/i.test(content.trim())) return 'link';
  if (/[{}<>]|function |const |let |var |import |class /.test(content)) return 'code';
  return 'text';
}

// ── File Attachment ──────────────────────────────────────────────────────────
attachBtn.addEventListener('click', async () => {
  const filePath = await window.colinks.selectFile();
  if (filePath) {
    attachedFilePath = filePath;
    updateFileBadge();
    updateSendButton();
  }
});

fileBadgeRemove.addEventListener('click', () => {
  attachedFilePath = null;
  updateFileBadge();
  updateSendButton();
});

function updateFileBadge() {
  if (attachedFilePath) {
    const name = attachedFilePath.split('/').pop();
    fileBadgeName.textContent = name;
    fileBadge.classList.add('visible');
  } else {
    fileBadge.classList.remove('visible');
  }
}

// ── Drag & Drop ──────────────────────────────────────────────────────────────
let dragCounter = 0;

dropZone.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
});

dropZone.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter === 0) dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropZone.classList.remove('drag-over');

  if (e.dataTransfer.files.length > 0) {
    const file = e.dataTransfer.files[0];
    // Electron provides the full path on dropped files
    if (file.path) {
      attachedFilePath = file.path;
      updateFileBadge();
      updateSendButton();
    }
  }
});

// ── Paste Image ──────────────────────────────────────────────────────────────
input.addEventListener('paste', async (e) => {
  const items = Array.from(e.clipboardData.items);
  const imageItem = items.find((item) => item.type.startsWith('image/'));

  if (imageItem) {
    e.preventDefault();
    const blob = imageItem.getAsFile();
    const buffer = await blob.arrayBuffer();
    const savedPath = await window.colinks.savePastedImage(buffer, imageItem.type);
    if (savedPath) {
      attachedFilePath = savedPath;
      updateFileBadge();
      updateSendButton();
    }
  }
});

// ── Link Handling ────────────────────────────────────────────────────────────
messagesEl.addEventListener('click', (e) => {
  const link = e.target.closest('a');
  if (link) {
    e.preventDefault();
    window.colinks.openExternal(link.href);
  }
});

// ── Helpers ──────────────────────────────────────────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function linkify(text) {
  return text.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" title="$1">$1</a>'
  );
}

function formatDay(dateStr) {
  const date = new Date(dateStr + 'T12:00:00');
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  if (dateStr === today.toISOString().split('T')[0]) return 'Today';
  if (dateStr === yesterday.toISOString().split('T')[0]) return 'Yesterday';

  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

function formatTime(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
