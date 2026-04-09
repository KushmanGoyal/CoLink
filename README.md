# CoLinks

Git-based messaging for cofounders. Ultra-fast, local-first.

## Quick Start

### 1. Initialize Git Repo

```bash
cd cofounder-chat
git init
git add .
git commit -m "initial"
```

### 2. Create GitHub Repo & Connect

```bash
# Create repo on GitHub, then:
git remote add origin https://github.com/YOUR_USERNAME/colinks.git
git branch -M main
git push -u origin main
```

### 3. Run the App

```bash
npm start
```

Then open http://localhost:3000

---

## How It Works

- **Your messages**: saved to `vishnu-messages/YYYY-MM-DD/messages.jsonl`
- **Cofounder messages**: saved to `kushman-messages/YYYY-MM-DD/messages.jsonl`
- **Files**: saved to `attachments/vishnu/YYYY-MM-DD/` or `attachments/kushman/YYYY-MM-DD/`
- **Sync**: Click SYNC to pull + push changes to GitHub

---

## Usage

1. Open the app
2. Type message and press Enter or click SEND
3. Click [+ FILE] to attach a file
4. Click [SYNC] to sync with GitHub (pull + push)
5. Click [PULL] to only fetch new messages
6. Click [PUSH] to only upload your messages

---

## For Your Cofounder

They need to:
1. Clone the repo
2. Change `USER = 'vishnu'` in server.js to their name
3. Run `npm start`

Now you're both set up!