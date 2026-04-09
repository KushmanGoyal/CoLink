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

### 3. Set Your User & Run

```bash
# For you (vishnu) - Windows:
$env:COLINKS_USER="vishnu"; npm start

# For you (vishnu) - Mac/Linux:
export COLINKS_USER=vishnu && npm start

# For your cofounder (kushman) - Windows:
$env:COLINKS_USER="kushman"; npm start

# For your cofounder (kushman) - Mac/Linux:
export COLINKS_USER=kushman && npm start
```

Then open http://localhost:3000

---

## How It Works

- **Your messages**: saved to `{your-name}-messages/YYYY-MM-DD/messages.jsonl`
- **Cofounder messages**: saved to their folder
- **Files**: saved to `attachments/{your-name}/YYYY-MM-DD/`
- **Sync**: Click SYNC to pull + push changes to GitHub
- **No conflicts**: Each person writes to their own folder - Git auto-merges!

---

## Set It Once (Optional)

**Windows (PowerShell)** - Add to your profile:
```powershell
# Run this once:
[System.Environment]::SetEnvironmentVariable("COLINKS_USER", "vishnu", "User")
```

**Mac/Linux** - Add to your shell config (`~/.bashrc` or `~/.zshrc`):
```bash
echo 'export COLINKS_USER=vishnu' >> ~/.bashrc
```

Then just run `npm start` normally.

---

## Usage

**Web UI:**
1. Open http://localhost:3000
2. Type message and press Enter or click SEND
3. Click [+ FILE] to attach a file
4. Click [SYNC] to sync with GitHub (pull + push)
5. Click [PULL] to only fetch new messages
6. Click [PUSH] to only upload your messages

**CLI:**
```bash
# Set user first (Windows):
$env:COLINKS_USER="vishnu"
node cli.js send "Hello world"

# Set user first (Mac/Linux):
export COLINKS_USER=vishnu
node cli.js send "Hello world"
```

---

## For Your Cofounder

1. Clone the repo
2. Set their user: `export COLINKS_USER=kushman`
3. Run `npm start`

That's it!