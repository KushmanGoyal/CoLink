#!/usr/bin/env node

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

function detectType(content) {
  const urlPattern = /^(https?:\/\/[^\s]+)$/;
  if (urlPattern.test(content.trim())) return 'link';
  if (content.includes('```') || content.includes('function') || content.includes('const ') || content.includes('let ')) return 'code';
  return 'text';
}

function gitCommit(msg) {
  try {
    execSync('git add .', { cwd: __dirname, stdio: 'ignore' });
    execSync(`git commit -m "${msg}"`, { cwd: __dirname, stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

function gitPull() {
  try {
    execSync('git pull --rebase', { cwd: __dirname, stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

function gitPush() {
  try {
    execSync('git push', { cwd: __dirname, stdio: 'ignore' });
    return true;
  } catch (e) {
    return false;
  }
}

function gitSync() {
  try {
    execSync('git pull --rebase', { cwd: __dirname, stdio: 'ignore' });
    execSync('git add .', { cwd: __dirname, stdio: 'ignore' });
    const status = execSync('git status --porcelain', { cwd: __dirname, encoding: 'utf-8' });
    if (status.trim()) {
      execSync(`git commit -m "sync ${getToday()}"`, { cwd: __dirname, stdio: 'ignore' });
      execSync('git push', { cwd: __dirname, stdio: 'ignore' });
    }
    return true;
  } catch (e) {
    return false;
  }
}

function printMessages(messages) {
  const grouped = {};
  messages.forEach(msg => {
    const date = msg.timestamp.split('T')[0];
    if (!grouped[date]) grouped[date] = [];
    grouped[date].push(msg);
  });
  
  Object.keys(grouped).sort().reverse().forEach(date => {
    console.log(`\n━━━ ${date} ━━━`);
    grouped[date].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp)).forEach(msg => {
      const time = new Date(msg.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const author = msg.author.toUpperCase().padEnd(8);
      const type = msg.type.toUpperCase().padEnd(6);
      console.log(`[${time}] ${author} ${type} :: ${msg.content}`);
    });
  });
}

const args = process.argv.slice(2);
const cmd = args[0];

if (cmd === 'send') {
  const content = args.slice(1).join(' ');
  if (!content) {
    console.log('Usage: colinks send <message>');
    process.exit(1);
  }
  const message = {
    id: require('crypto').randomUUID(),
    type: detectType(content),
    content,
    timestamp: new Date().toISOString()
  };
  addMessage(message);
  gitCommit('new message');
  console.log('✓ Message sent');
} 
else if (cmd === 'pull') {
  gitPull();
  console.log('✓ Pulled latest');
}
else if (cmd === 'push') {
  gitPush();
  console.log('✓ Pushed changes');
}
else if (cmd === 'sync') {
  gitSync();
  console.log('✓ Synced');
}
else if (cmd === 'ls') {
  const messages = readAllMessages();
  if (messages.length === 0) {
    console.log('No messages yet.');
  } else {
    printMessages(messages);
  }
}
else if (cmd === 'today') {
  const today = getToday();
  const messages = readAllMessages().filter(m => m.day === today);
  if (messages.length === 0) {
    console.log('No messages today.');
  } else {
    printMessages(messages);
  }
}
else if (cmd === 'files') {
  const all = [];
  USERS.forEach(user => {
    const attachDir = path.join(__dirname, 'attachments', user);
    if (!fs.existsSync(attachDir)) return;
    const days = fs.readdirSync(attachDir);
    days.forEach(day => {
      const dayDir = path.join(attachDir, day);
      if (!fs.statSync(dayDir).isDirectory()) return;
      const files = fs.readdirSync(dayDir);
      files.forEach(f => {
        all.push({ user, day, file: f });
      });
    });
  });
  if (all.length === 0) {
    console.log('No files yet.');
  } else {
    console.log('━━━ FILES ━━━');
    all.sort((a, b) => b.day.localeCompare(a.day)).forEach(f => {
      console.log(`${f.day} [${f.user}] ${f.file}`);
    });
  }
}
else if (cmd === 'help' || !cmd) {
  console.log(`
CoLinks CLI - Git-based messaging

Usage:
  colinks send <message>    Send a message
  colinks today             Show today's messages
  colinks ls                Show all messages
  colinks files             Show all files
  colinks pull              Pull latest from Git
  colinks push              Push your changes
  colinks sync              Pull + push
  colinks help              Show this help

Note: Requires git initialized and GitHub remote configured.
`);
}
else {
  console.log(`Unknown command: ${cmd}`);
  console.log('Run "colinks help" for usage');
}