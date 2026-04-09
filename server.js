const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const USER = process.env.COLINKS_USER || 'vishnu';
const USERS = ['vishnu', 'kushman'];

function getToday() {
  return new Date().toISOString().split('T')[0];
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getMessagesDir(user) {
  return path.join(__dirname, `${user}-messages`, getToday());
}

function getAttachmentsDir(user) {
  return path.join(__dirname, 'attachments', user, getToday());
}

function readAllMessages() {
  const messages = [];

  USERS.forEach(user => {
    const userDir = path.join(__dirname, `${user}-messages`);
    if (!fs.existsSync(userDir)) return;

    const days = fs.readdirSync(userDir);
    days.forEach(day => {
      const dayDir = path.join(userDir, day);
      if (!fs.statSync(dayDir).isDirectory()) return;

      const msgFile = path.join(dayDir, 'messages.jsonl');
      if (!fs.existsSync(msgFile)) return;

      const lines = fs.readFileSync(msgFile, 'utf-8').split('\n').filter(l => l.trim());
      lines.forEach(line => {
        try {
          const msg = JSON.parse(line);
          msg.author = user;
          msg.day = day;
          messages.push(msg);
        } catch (e) {}
      });
    });
  });

  return messages.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
}

function addMessage(message) {
  const msgDir = getMessagesDir(USER);
  const msgFile = path.join(msgDir, 'messages.jsonl');

  ensureDir(msgDir);

  const line = JSON.stringify(message) + '\n';
  fs.appendFileSync(msgFile, line);
}

function saveFile(file, messageId) {
  const attachDir = getAttachmentsDir(USER);
  ensureDir(attachDir);

  const ext = path.extname(file.name);
  const dest = path.join(attachDir, `${messageId}${ext}`);

  return new Promise((resolve, reject) => {
    const writeStream = fs.createWriteStream(dest);
    file.stream().pipe(writeStream);
    writeStream.on('finish', () => resolve(path.basename(dest)));
    writeStream.on('error', reject);
  });
}

function gitCommit(msg) {
  try {
    execSync('git add .', { cwd: __dirname, stdio: 'ignore' });
    execSync('git commit -m ' + JSON.stringify(msg), { cwd: __dirname, stdio: 'ignore' });
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function gitPull() {
  try {
    const status = execSync('git status --porcelain', { cwd: __dirname, encoding: 'utf-8' });
    const hadChanges = status.trim().length > 0;
    if (hadChanges) {
      execSync('git stash', { cwd: __dirname, stdio: 'ignore' });
    }
    execSync('git pull --rebase', { cwd: __dirname, stdio: 'ignore' });
    if (hadChanges) {
      execSync('git stash pop', { cwd: __dirname, stdio: 'ignore' });
    }
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function gitPush() {
  try {
    execSync('git push', { cwd: __dirname, stdio: 'ignore' });
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function gitSync() {
  try {
    // 1. Stage and commit local changes first (clean working tree needed for rebase)
    execSync('git add .', { cwd: __dirname, stdio: 'ignore' });
    const status = execSync('git status --porcelain', { cwd: __dirname, encoding: 'utf-8' });
    if (status.trim()) {
      execSync('git commit -m ' + JSON.stringify('sync ' + getToday()), { cwd: __dirname, stdio: 'ignore' });
    }
    // 2. Pull with rebase (now safe — working tree is clean)
    execSync('git pull --rebase', { cwd: __dirname, stdio: 'ignore' });
    // 3. Always push — local commits (including rebased ones) need to reach remote
    execSync('git push', { cwd: __dirname, stdio: 'ignore' });
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

function getLastSyncTime() {
  try {
    const log = execSync('git log -1 --format=%ci', { cwd: __dirname, encoding: 'utf-8' });
    return log.trim();
  } catch (e) {
    return null;
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === '/') {
    fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
      if (err) {
        res.writeHead(500);
        res.end('Error loading page');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(data);
    });
    return;
  }

  if (req.url === '/api/messages') {
    const messages = readAllMessages();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      messages,
      lastSync: getLastSyncTime()
    }));
    return;
  }

  if (req.url === '/api/send' && req.method === 'POST') {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      const boundary = req.headers['content-type'].split('boundary=')[1];
      const parts = Buffer.concat(chunks).toString().split('--' + boundary);

      let message = null;

      parts.forEach(part => {
        if (part.includes('name="message"')) {
          const jsonMatch = part.match(/\{.*\}/s);
          if (jsonMatch) message = JSON.parse(jsonMatch[0]);
        }
        if (part.includes('name="file"') && part.includes('filename')) {
          const filenameMatch = part.match(/filename="([^"]+)"/);
          if (filenameMatch) {
            const filename = filenameMatch[1];
            const fileData = part.split('\r\n\r\n')[1];
            if (fileData) {
              const attachDir = getAttachmentsDir(USER);
              ensureDir(attachDir);
              const dest = path.join(attachDir, filename);
              fs.writeFileSync(dest, Buffer.from(fileData.replace(/\r\n$/, '')));
              if (message) message.filePath = filename;
            }
          }
        }
      });

      if (message) {
        addMessage(message);
        gitCommit('new message');
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true }));
    });
    return;
  }

  if (req.url === '/api/sync' && req.method === 'POST') {
    const result = gitSync();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ...result, timestamp: getLastSyncTime() }));
    return;
  }

  if (req.url === '/api/pull' && req.method === 'POST') {
    const result = gitPull();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return;
  }

  if (req.url === '/api/push' && req.method === 'POST') {
    const result = gitPush();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(result));
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`CoLinks running at http://localhost:${PORT}`);
});
