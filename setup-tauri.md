# Setup Tauri for React Desktop App

## What is Tauri?
- **Rust-based** desktop app framework
- **Smaller file size** than Electron (~10MB vs ~100MB)
- **Better performance** and security
- **Cross-platform** (Windows, Mac, Linux)

## Setup Steps

### 1. Install Rust
```bash
# Install Rust (one-time setup)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

### 2. Install Tauri CLI
```bash
npm install -D @tauri-apps/cli
```

### 3. Initialize Tauri
```bash
npx tauri init
```

### 4. Update package.json
```json
{
  "scripts": {
    "tauri": "tauri",
    "tauri:dev": "tauri dev",
    "tauri:build": "npm run build && tauri build"
  }
}
```

### 5. Build Desktop App
```bash
npm run build        # Build React app first
npm run tauri:build  # Create desktop executable
```

## Result
- Creates `.exe` file in `src-tauri/target/release/`
- File size: ~10-20MB (much smaller than Electron)
- Native OS integration

## Pros & Cons
✅ **Pros**: Small size, fast performance, secure
❌ **Cons**: Learning curve, Rust dependency
