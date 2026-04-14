# IoT Simulator Service - Build Instructions

## Overview
This document describes how to build the IoT Simulator Service as a standalone executable that includes the React UI and manages its own data directory.

## Prerequisites
- Node.js 18+ installed
- NPM or Yarn package manager
- React build should be present in the `public/` directory
- Ensure all dependencies are installed: `npm install`

## Build Configuration

### Updated package.json Features:
- ✅ **React Build Serving**: Public folder contains React build and is served automatically
- ✅ **Standalone Executable**: Creates self-contained .exe/.bin files
- ✅ **Environment Configuration**: .env file is copied to build directory
- ✅ **Dynamic Data Directory**: Data folder is created when users interact with UI (not included in build)
- ✅ **Cross-Platform**: Support for Windows, Linux, and macOS builds

### Build Scripts Available:
```bash
# Windows executable
npm run build:win

# Linux executable  
npm run build:linux

# macOS executable
npm run build:mac

# Generic executable (current platform)
npm run build:exe
```

## Build Process

1. **Prepare Build Environment**:
   ```bash
   npm run prebuild
   ```
   This script:
   - Creates `release/` directory
   - Copies `.env` file (or creates default one)
   - Validates React build presence
   - Creates startup instructions

2. **Build Executable**:
   ```bash
   npm run build:win  # or build:linux, build:mac
   ```

3. **Output Location**:
   - Executable: `release/iot-simulator.exe` (Windows) or `release/iot-simulator-linux` (Linux)
   - Configuration: `release/.env`
   - Instructions: `release/README.txt`

## Deployment

### What Gets Included in the Build:
- ✅ All Node.js source code (`src/**/*.js`)
- ✅ React build files (`public/**/*`)
- ✅ OPC-UA dependencies and certificates
- ✅ Environment configuration template
- ❌ Data directory (created dynamically)
- ❌ Test files
- ❌ Development dependencies

### Deployment Structure:
```
release/
├── iot-simulator.exe          # Main executable
├── .env                       # Configuration file
└── README.txt                # User instructions

# Created at runtime:
data/                          # Created when user first interacts
├── folder.json               # Folder structure
├── sensors.json              # Sensor definitions  
├── preferences.json          # User preferences
├── placedSensors.json        # Deployed sensors
├── projectImages/            # Uploaded images
└── default_device.json       # Default device config

logs/                         # Created when logging starts
└── app.log                   # Application logs
```

## Environment Configuration

Create a `.env` file in your project root with the following variables:

```bash
# Copy from env.example.txt and customize
cp env.example.txt .env
```

Key environment variables:
- `PORT=3005` - Server port
- `NODE_ENV=production` - Environment mode
- `OPEN=false` - Auto-open browser (set to false for server deployment)
- `DISABLE_PROTOCOLS=false` - Enable/disable MQTT/OPC-UA protocols
- Database, MQTT, OPC-UA settings (all optional)

## Running the Built Application

1. **Copy files to target server**:
   ```bash
   # Copy entire release directory
   scp -r release/ user@server:/opt/iot-simulator/
   ```

2. **Run the executable**:
   ```bash
   # Windows
   ./iot-simulator.exe

   # Linux/Mac  
   chmod +x ./iot-simulator-linux
   ./iot-simulator-linux
   ```

3. **Access the UI**:
   ```
   http://localhost:3005
   ```

## Troubleshooting

### Common Issues:

1. **"Public directory not found"**:
   - Ensure React build is in `public/` directory
   - Run your React build process before building the executable

2. **"Data directory errors"**:
   - The application will automatically create the data directory
   - Ensure write permissions in the deployment directory

3. **"Protocol initialization failed"**:
   - Set `DISABLE_PROTOCOLS=true` in .env if MQTT/OPC-UA not needed
   - Check MQTT broker connectivity and OPC-UA port availability

4. **"Port already in use"**:
   - Change `PORT` in .env file
   - Check for other services using the same port

### Development vs Production:

**Development** (npm start):
- Hot reload enabled
- Detailed error messages
- Auto-opens browser
- Debug logging

**Production** (executable):
- No hot reload
- Minimal error exposure
- No auto-open browser
- Info-level logging
- Self-contained with React build

## Security Notes

- The executable includes all source code (no-bytecode mode for compatibility)
- Environment variables are stored in plain text .env file
- Consider encrypting sensitive configuration data
- Default CORS allows localhost origins for development

## Support

For build issues or deployment questions, contact Conexao Technology Solutions Pvt Ltd.
