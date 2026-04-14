// src/routes/mqttRoutes.js
import express from 'express';
import protocolManager from '../protocols/ProtocolManager.js';
// Note: avoid createRequire(import.meta.url); use dynamic import instead

const router = express.Router();

// Try to load XML validator if present (optional dependency)
let xmlValidator = null;
(async () => {
  try {
    // fast-xml-parser v4 API
    const fxp = await import('fast-xml-parser');
    xmlValidator = fxp?.default || fxp; // { XMLValidator, XMLParser }
  } catch (_) {
    // optional dependency; ignore if not installed
  }
})();

// POST /api/mqtt/connect
// Body (optional): { url, username, password, clientId, clean, keepalive, reconnectPeriod, options }
router.post('/connect', async (req, res) => {
  try {
    const cfg = req.body || {};
    const mqtt = protocolManager.getMqtt();
    if (!mqtt) return res.status(500).json({ success: false, error: 'MQTT protocol not registered' });

    await mqtt.initConnection(cfg);
    return res.status(200).json({ success: true, status: mqtt.getStatus() });
  } catch (e) {
    return res.status(500).json({ success: false, error: String(e?.message || e) });
  }
});

// POST /api/mqtt/disconnect
router.post('/disconnect', async (_req, res) => {
  try {
    const mqtt = protocolManager.getMqtt();
    if (!mqtt) return res.status(500).json({ success: false, error: 'MQTT protocol not registered' });

    await mqtt.disconnect();
    return res.status(200).json({ success: true });
  } catch (e) {
    return res.status(500).json({ success: false, error: String(e?.message || e) });
  }
});

// Helpers
const normalizeForFormat = (payload, format) => {
  const fmt = (format || 'raw').toString().toLowerCase();
  if (fmt === 'json') {
    if (payload === undefined || payload === null) {
      throw new Error('JSON payload is required');
    }
    if (typeof payload === 'string') {
      // Must be valid JSON text
      const parsed = JSON.parse(payload);
      return JSON.stringify(parsed);
    }
    // Object/array -> stringify
    return JSON.stringify(payload);
  }

  if (fmt === 'xml') {
    if (payload === undefined || payload === null) {
      throw new Error('XML payload is required');
    }
    const xmlText = typeof payload === 'string' ? payload : String(payload);
    if (xmlValidator?.XMLValidator) {
      const res = xmlValidator.XMLValidator.validate(xmlText);
      if (res !== true) {
        // fast-xml-parser returns an error object when invalid
        const reason = typeof res === 'object' ? (res.err?.msg || 'Invalid XML') : 'Invalid XML';
        throw new Error(reason);
      }
    }
    return xmlText;
  }

  // raw: publish as-is stringified
  if (payload === undefined || payload === null) return '';
  return typeof payload === 'string' ? payload : String(payload);
};

// POST /api/mqtt/publish
// Body: { topic: string, payload: any, qos?: 0|1|2, retain?: boolean, format?: 'raw'|'json'|'xml' }
router.post('/publish', async (req, res) => {
  try {
    const { topic, payload, qos, retain, format } = req.body || {};
    if (!topic) return res.status(400).json({ success: false, error: 'topic is required' });

    const mqtt = protocolManager.getMqtt();
    
    // If MQTT is not connected, return success anyway to prevent UI errors
    if (!mqtt || !mqtt.connected) {
      console.warn(`[MQTT] Publish attempted but MQTT not connected. Topic: ${topic}`);
      return res.status(200).json({ 
        success: true, 
        topic, 
        warning: 'MQTT not connected - message not published',
        meta: { format: (format || 'raw').toString().toLowerCase(), mqttConnected: false }
      });
    }

    // Normalize/validate per format
    let toSend;
    try {
      toSend = normalizeForFormat(payload, format);
    } catch (e) {
      return res.status(400).json({ success: false, error: e?.message || 'Invalid payload' });
    }

    try {
      await mqtt.publishTopic(topic, toSend, {
        qos: Number.isInteger(qos) ? qos : 0,
        retain: typeof retain === 'boolean' ? retain : true,
      });

      const meta = { format: (format || 'raw').toString().toLowerCase(), usedXmlValidator: Boolean(xmlValidator?.XMLValidator), mqttConnected: true };
      return res.status(200).json({ success: true, topic, meta });
    } catch (publishError) {
      console.warn(`[MQTT] Publish error for topic ${topic}:`, publishError?.message || publishError);
      // Return success to prevent UI errors, but log the issue
      return res.status(200).json({ 
        success: true, 
        topic, 
        warning: 'MQTT publish failed',
        meta: { format: (format || 'raw').toString().toLowerCase(), mqttConnected: false }
      });
    }
  } catch (e) {
    console.warn(`[MQTT] General publish error:`, e?.message || e);
    return res.status(200).json({ 
      success: true, 
      topic: req.body?.topic, 
      warning: 'MQTT error occurred',
      meta: { mqttConnected: false }
    });
  }
});

// POST /api/mqtt/subscribe
// Body: { topic: string }
router.post('/subscribe', async (req, res) => {
  try {
    const { topic } = req.body || {};
    if (!topic) return res.status(400).json({ success: false, error: 'topic is required' });
    const mqtt = protocolManager.getMqtt();
    
    // If MQTT is not connected, return success anyway to prevent UI errors
    if (!mqtt || !mqtt.connected) {
      console.warn(`[MQTT] Subscribe attempted but MQTT not connected. Topic: ${topic}`);
      return res.status(200).json({ success: true, subscribed: topic, warning: 'MQTT not connected' });
    }

    try {
      await mqtt.subscribe(topic, () => {});
      return res.status(200).json({ success: true, subscribed: topic });
    } catch (subscribeError) {
      console.warn(`[MQTT] Subscribe error for topic ${topic}:`, subscribeError?.message || subscribeError);
      return res.status(200).json({ success: true, subscribed: topic, warning: 'MQTT subscribe failed' });
    }
  } catch (e) {
    console.warn(`[MQTT] General subscribe error:`, e?.message || e);
    return res.status(200).json({ success: true, subscribed: req.body?.topic, warning: 'MQTT error occurred' });
  }
});

// POST /api/mqtt/unsubscribe
// Body: { topic: string }
router.post('/unsubscribe', async (req, res) => {
  try {
    const { topic } = req.body || {};
    if (!topic) return res.status(400).json({ success: false, error: 'topic is required' });
    const mqtt = protocolManager.getMqtt();
    
    // If MQTT is not connected, return success anyway to prevent UI errors
    if (!mqtt || !mqtt.connected) {
      console.warn(`[MQTT] Unsubscribe attempted but MQTT not connected. Topic: ${topic}`);
      return res.status(200).json({ success: true, unsubscribed: topic, warning: 'MQTT not connected' });
    }

    await mqtt.unsubscribe(topic);
    return res.status(200).json({ success: true, unsubscribed: topic });
  } catch (e) {
    console.warn(`[MQTT] Unsubscribe error for topic ${req.body?.topic}:`, e?.message || e);
    // Return success to prevent UI errors, but log the issue
    return res.status(200).json({ success: true, unsubscribed: req.body?.topic, warning: 'MQTT error occurred' });
  }
});

// GET /api/mqtt/status
router.get('/status', (req, res) => {
  try {
    const mqtt = protocolManager.getMqtt();
    if (!mqtt) return res.status(500).json({ success: false, error: 'MQTT protocol not registered' });
    return res.status(200).json({ success: true, status: mqtt.getStatus() });
  } catch (e) {
    return res.status(500).json({ success: false, error: String(e?.message || e) });
  }
});

// GET /api/mqtt/messages?limit=100
router.get('/messages', (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10);
    const mqtt = protocolManager.getMqtt();
    if (!mqtt) return res.status(500).json({ success: false, error: 'MQTT protocol not registered' });
    const msgs = mqtt.getMessages(Number.isFinite(limit) ? limit : 100);
    return res.status(200).json({ success: true, messages: msgs });
  } catch (e) {
    return res.status(500).json({ success: false, error: String(e?.message || e) });
  }
});

export default router;
