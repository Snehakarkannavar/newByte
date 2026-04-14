// src/routes/opcRoutes.js
import express from 'express';
import protocolManager from '../protocols/ProtocolManager.js';

const router = express.Router();

// POST /api/opc/publish
// Body options:
// - { folderId, pointName, value, type? }  -> derives nodeId as s=<folderPath>/<pointName>
// - OR { pointOrd, value, type? }          -> uses explicit s=<pointOrd>
router.post('/publish', async (req, res) => {
  try {
    const { folderId, pointName, pointOrd, value, type } = req.body || {};

    const opc = protocolManager.getProtocol('opcua');
    if (!opc) return res.status(500).json({ success: false, error: 'OPC UA protocol not registered' });

    if (!opc.connected) return res.status(503).json({ success: false, error: 'OPC UA server not started' });

    if (!pointOrd && !(folderId && pointName)) {
      return res.status(400).json({ success: false, error: 'Provide either pointOrd or (folderId and pointName)' });
    }

    // Pass through as-is; OpcProtocol.publish can derive pointOrd from folderId+pointName
    const pointConfig = pointOrd
      ? { pointOrd, type }
      : { folderId, pointName, type };

    await opc.publish(pointConfig, value);

    return res.status(200).json({ success: true });
  } catch (e) {
    return res.status(500).json({ success: false, error: String(e?.message || e) });
  }
});

export default router;
